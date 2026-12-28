import { cw, logs } from './aws.mjs';
import { CreateLogGroupCommand, PutRetentionPolicyCommand } from '@aws-sdk/client-cloudwatch-logs';
import { PutMetricDataCommand, PutMetricAlarmCommand, DescribeAlarmsCommand } from '@aws-sdk/client-cloudwatch';

export async function main() {
  // TODO 1: the log group '/op-ops/orders-api' with 14 days of retention (logs client)

  // TODO 2: the custom metric OrdersCreated (cw client)

  // TODO 3: the alarm 'op-ops-api-5xx' on the ALB's 5XX count

  // TODO 4: DescribeAlarmsCommand → return the StateValue
  return undefined;
}
