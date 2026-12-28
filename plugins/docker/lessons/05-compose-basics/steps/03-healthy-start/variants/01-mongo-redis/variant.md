This API uses **MongoDB** and **Redis**. Make it start only when both are ready:

1. `mongo` gets a healthcheck that runs **`mongosh`** with a `ping` command (`db.adminCommand('ping')`), with `interval`, `timeout` and `retries`;
2. `redis` gets a healthcheck that runs **`redis-cli ping`**, with the same three timings;
3. `api` waits until **both** are healthy.
