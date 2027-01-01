---
id: background-work
title: Task queues and Celery
order: 14
minutes: 16
interviewWeight: 2
topics: [celery, django tasks, task queue, background jobs, idempotency]
---

## concept
What BullMQ is for Node, **Celery** is for Python: workers in processes of their own take jobs from a broker (Redis or RabbitMQ). FastAPI and Flask projects use it as well. Smaller choices are RQ, Dramatiq and arq.

Since version 6.0, Django has a small **Tasks** API of its own. It defines tasks and puts them into a backend that you choose in the settings. The worker comes from elsewhere. This lesson uses it for real, because the two questions that matter are the same for every queue: **when is the job put in**, and **what if it runs twice**.

Celery needs a broker and a worker process, so its step here is read and predict.

## step task-on-commit
title: Enqueue after the commit, run twice
kind: code
lang: python
check: lib
minutes: 11

### concept
```python
from django.tasks import task

@task
def send_receipt(order_id):
    order = Order.objects.get(pk=order_id)
    ...

send_receipt.enqueue(order.pk)           # Celery: send_receipt.delay(order.pk)
```

**When to enqueue.** A worker is fast. Put the job in before the transaction has committed, and the worker looks for a row that isn't there yet, or never will be after a rollback:

```python
with transaction.atomic():
    order = Order.objects.create(...)
    transaction.on_commit(lambda: send_receipt.enqueue(order.pk))      # Celery: send_receipt.delay_on_commit(order.pk)
```

**What to pass.** Arguments travel as JSON, so pass the **id**. A whole object doesn't fit, and it would be stale by the time the job runs.

**What if it runs twice?** Queues promise *at least once*. A worker that dies after the work and before the confirmation leaves a job that is delivered again. So a task first looks whether its work is already done. That is called **idempotent**.

One gap remains. If the process dies between the commit and the `on_commit` hook, the job is lost. When that isn't acceptable, write the job into a table in the same transaction (the outbox pattern, in the Microservices lab).

### interview
I enqueue with on_commit, so a worker never sees a row that isn't committed yet, or that was rolled back. I pass ids and let the task load fresh data. And since every queue delivers at least once, the task checks whether the work is already done before it does it, for example with a timestamp that it sets with a conditional update.

### task
`apply(job, email)` in `jobs/services.py` sends the mail itself. Move it into a task:

- `send_confirmation(application_id)` in `jobs/tasks.py` is a Django task. It loads the application, sends the mail and sets `confirmed_at`;
- `apply` enqueues it with the **id**, and only when the transaction has committed;
- running the task **twice** sends one mail;
- an application that was deleted in the meantime is no error: nothing is sent.

### hints
1. Decorate the function in tasks.py, and call its enqueue method from the hook that waits for the commit.
2. In the task, look for the application with a filter instead of get, so that a missing one is just nothing.
3. The column confirmed_at already tells you whether the mail went out.
4. To be safe when two workers have the same job, mark the row first with an update that only matches when it isn't confirmed yet, and see how many rows changed.

## step celery-redelivery
title: The worker that died at a bad moment
kind: predict
lang: python
answer: 2
minutes: 5

### concept
By default a Celery worker confirms a job **before** it runs it. A worker that dies in the middle loses the job. With `acks_late=True` it confirms **after** the task has finished:

```python
@shared_task(acks_late=True, autoretry_for=(ConnectionError,), retry_backoff=True, max_retries=5)
def charge(order_id):
    order = Order.objects.get(pk=order_id)
    bank.charge(order.card, order.amount)      # the money moves
    order.paid = True                          # <- the server loses power before this line
    order.save()
```

### task
The server with the worker comes back, or another worker is running. What happens to the order?

### choices
1. Nothing: the job was confirmed, so the order stays unpaid in the database although the bank was charged
2. `autoretry_for` notices the crash and continues at `order.paid = True`
3. The job is delivered again and the customer is charged twice
4. Celery sees that `charge` already ran and skips the bank

### why
The job wasn't confirmed, so the broker gives it to a worker again. RabbitMQ does so as soon as the connection is gone, Redis after the *visibility timeout* (an hour by default). The task starts **from the top**, and charges again. `autoretry_for` is about exceptions inside a running task, and can't help a process that is gone.

Choice 1 is what happens **without** `acks_late`. So you choose between "maybe never" and "maybe twice". For most work, choose twice and make the task **idempotent**: here, send the bank an idempotency key made from the order's id, and check `order.paid` first.

The same Redis timeout has a second trap: a task that is scheduled further ahead than an hour, or simply runs longer, is delivered a second time while the first one is still going.

### interview
Celery confirms a job before running it by default, so a crash loses it. With late acknowledgement a crash delivers it again, from the beginning. I prefer that and make the task idempotent: check the state first and pass an idempotency key to the payment provider. With Redis as the broker I also set the visibility timeout above the longest task, or long tasks run twice.
