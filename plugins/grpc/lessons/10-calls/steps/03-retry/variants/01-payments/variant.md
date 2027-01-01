Write the `serviceConfig` for the service `bank.v1.Payments`:

- `GetPayment`: on `UNAVAILABLE` and on `RESOURCE_EXHAUSTED`, at most **3 attempts** in total. Wait about 0.5 s before the second attempt and about 1.5 s before the third, never above 3 s. The whole call takes at most **4 seconds**.
- `Transfer`: **no retry**, at most **8 seconds**.
- All other methods: no retry, at most **1 second**.
