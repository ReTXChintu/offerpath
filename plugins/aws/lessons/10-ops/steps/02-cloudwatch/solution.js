import { cw, logs } from './aws.mjs';
import { CreateLogGroupCommand, PutRetentionPolicyCommand } from '@aws-sdk/client-cloudwatch-logs';
import { PutMetricDataCommand, PutMetricAlarmCommand, DescribeAlarmsCommand } from '@aws-sdk/client-cloudwatch';

export async function main() {
  await logs.send(new CreateLogGroupCommand({ logGroupName: '/op-ops/orders-api' }));
  await logs.send(new PutRetentionPolicyCommand({ logGroupName: '/op-ops/orders-api', retentionInDays: 14 }));

  await cw.send(
    new PutMetricDataCommand({
      Namespace: 'Offerpath/OrdersApi',
      MetricData: [
        {
          MetricName: 'OrdersCreated',
          Value: 3,
          Unit: 'Count',
          Dimensions: [{ Name: 'Service', Value: 'orders' }],
        },
      ],
    }),
  );

  await cw.send(
    new PutMetricAlarmCommand({
      AlarmName: 'op-ops-api-5xx',
      AlarmDescription: 'More than 5 server errors in 1 minute',
      Namespace: 'AWS/ApplicationELB',
      MetricName: 'HTTPCode_Target_5XX_Count',
      Statistic: 'Sum',
      Period: 60,
      EvaluationPeriods: 1,
      Threshold: 5,
      ComparisonOperator: 'GreaterThanThreshold',
      TreatMissingData: 'notBreaching',
      // AlarmActions: [snsTopicArn],   // at work: notify the on-call person
    }),
  );

  const { MetricAlarms = [] } = await cw.send(new DescribeAlarmsCommand({ AlarmNames: ['op-ops-api-5xx'] }));
  return MetricAlarms[0]?.StateValue;
}
