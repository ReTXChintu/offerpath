All services send their logs to RabbitMQ with the routing key `<service>.<level>`, for example `payments.error`; some keys have a third word, such as `payments.error.card`. Write `setUp(channel)` with a **topic** exchange `logs` and three durable queues:

- `alerts` gets the keys that are exactly `<any service>.error`, and `payments.warn`;
- `payments.all` gets everything from the service `payments`, however many words follow;
- `archive` gets every message.

It must be safe to run twice.
