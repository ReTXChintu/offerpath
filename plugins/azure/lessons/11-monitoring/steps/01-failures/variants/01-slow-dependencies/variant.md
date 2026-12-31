The app is slow. The table `dependencies` holds what it calls, with the columns `timestamp`, `target`, `type`, `duration` (ms), `success` and `operation_Id`. (Nothing is sampled here, so you may count rows.)

For the **last 30 minutes**, show the **two** targets with the highest 95th percentile of `duration`, the slowest first:

- `target`
- `p95`: the 95th percentile of the duration
- `failedPercent`: the share of failed calls in percent, rounded to one decimal
