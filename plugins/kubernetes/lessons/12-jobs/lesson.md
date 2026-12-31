---
id: jobs
title: Jobs and CronJobs
order: 12
minutes: 12
interviewWeight: 2
topics: [kubernetes, jobs, cronjobs, batch, migrations, idempotency]
---

## step migration
title: Run it once, until it works
kind: code
lang: yaml
check: script
minutes: 6

### concept
A Deployment keeps things running for ever: a program that finishes is started again. For work that **ends**, there is the **Job**: it runs a pod until it exits with code 0, and tries again when it fails.

```yaml
apiVersion: batch/v1
kind: Job
metadata: { name: import }
spec:
  backoffLimit: 4                # retries before the Job gives up (default 6)
  activeDeadlineSeconds: 600     # give up after this time in any case
  ttlSecondsAfterFinished: 3600  # clean up an hour after the end
  template:
    spec:
      restartPolicy: Never       # or OnFailure; Always isn't allowed
      containers: [ … ]
```

- `Never`: every try is a **new pod**, so the logs of the failed ones stay.
- `OnFailure`: the container restarts in the same pod.
- The pauses between tries grow: 10 s, 20 s, 40 s, up to ten minutes.

A Job can run **more than once**: after a failure half way, or when a node dies. So the work must be safe to repeat.

### interview
A Job runs pods to completion and retries failures up to the backoffLimit with growing pauses. I use it for migrations, imports and one-off work, set a deadline so it can't hang for ever, and a TTL so finished Jobs disappear. Kubernetes doesn't promise exactly once, so the work has to be idempotent. In a release I run the migration as a Job before the new version rolls out, not in every pod at its start.

### task
The database migration runs as a Deployment, so it starts again and again after it has finished. Turn it into a Job named `migrate`:

1. every try gets its **own pod**, so the logs of a failed one can be read;
2. at most **3 retries**;
3. it gives up after **5 minutes** in any case.

The database is sometimes not ready yet, so the first tries may fail.

### hints
1. A Job has no replicas and no selector, only a template and its limits.
2. The policy for restarts must be written, because its default isn't allowed for Jobs. Which of the two others creates a new pod for each try?

## step cronjob
title: Every night, but only once
kind: code
lang: yaml
check: script
minutes: 6

### concept
A **CronJob** creates a Job on a schedule:

```
┌ minute  ┌ hour  ┌ day of the month  ┌ month  ┌ day of the week (0 is Sunday)
*/10      *       *                   *        1-5      every 10 minutes, Monday to Friday
```

What people forget:

- **`timeZone`**: without it, the schedule uses the control plane's zone, usually UTC. With `timeZone: Asia/Kolkata` it follows the clock there.
- **`concurrencyPolicy`**: what if the last run is still going? `Allow` (the default) starts a second one beside it, `Forbid` skips this run, `Replace` stops the old one.
- **`startingDeadlineSeconds`**: how late a run may still start when the controller was down.
- Old Jobs are kept for their logs: 3 successful ones and 1 failed one, by default.

A run may be skipped or, rarely, started twice. Again: make the work safe to repeat, for example "invoices for the 14th" instead of "invoices since the last run".

### interview
A CronJob creates a Job on a cron schedule. I always set the time zone, and a concurrency policy: Forbid when two runs would disturb each other. Kubernetes says a run may be missed or happen twice, so each run should be idempotent and know which period it covers. I also want an alert when a job hasn't succeeded for a day, because a CronJob that fails quietly is easy to miss.

### task
The invoices are made every night. Fix the CronJob:

1. it runs at **02:30** in the time zone **Asia/Kolkata**, every day;
2. when the last run is still going, the new one is **skipped**. Two runs side by side send some invoices twice;
3. a run is stopped after **2 hours**.

### hints
1. The schedule starts with the minute, then the hour. The zone is a field of its own.
2. The third point belongs to the Job, not to the CronJob: look one level deeper, in the job template's own spec.
