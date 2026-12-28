import { DescribeLogGroupsCommand } from '@aws-sdk/client-cloudwatch-logs';
import { DescribeAlarmsCommand } from '@aws-sdk/client-cloudwatch';

const GROUP = '/op-ops/orders-api';
const ALARM = 'op-ops-api-5xx';

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const { logGroups = [] } = await ctx.aws.logs.send(new DescribeLogGroupsCommand({ logGroupNamePrefix: GROUP }));
  const g = logGroups.find((x) => x.logGroupName === GROUP);
  t.ok(g, `The log group ${GROUP} exists`, `Create the log group ${GROUP} with CreateLogGroupCommand.`);
  t.equal(g?.retentionInDays, 14, 'Its retention is 14 days', `Set retentionInDays to 14 with PutRetentionPolicyCommand; got ${ctx.show(g?.retentionInDays)}.`);
  const metric = ctx
    .calls()
    .filter((c) => c.command === 'PutMetricDataCommand' && c.input.Namespace === 'Offerpath/OrdersApi')
    .flatMap((c) => c.input.MetricData ?? [])
    .find((m) => m.MetricName === 'OrdersCreated');
  t.ok(metric && metric.Value === 3 && metric.Unit === 'Count' && (metric.Dimensions ?? []).some((d) => d.Name === 'Service' && d.Value === 'orders'), 'OrdersCreated = 3 (Count, Service=orders) was published', `Publish OrdersCreated in the namespace Offerpath/OrdersApi with Value 3, Unit Count and the dimension Service=orders; got ${ctx.show(metric)}.`);
  const { MetricAlarms = [] } = await ctx.aws.cw.send(new DescribeAlarmsCommand({ AlarmNames: [ALARM] }));
  const a = MetricAlarms[0];
  if (!t.ok(a, `The alarm ${ALARM} exists`, `Create the alarm ${ALARM} with PutMetricAlarmCommand.`)) return;
  t.ok(a.Namespace === 'AWS/ApplicationELB' && a.MetricName === 'HTTPCode_Target_5XX_Count', 'It watches the ALB’s 5XX count', 'Watch HTTPCode_Target_5XX_Count in the namespace AWS/ApplicationELB.');
  t.ok(a.Statistic === 'Sum' && a.Period === 60 && a.EvaluationPeriods === 1, 'Sum over 60 seconds, 1 period', `Use Statistic Sum, Period 60 and EvaluationPeriods 1; got ${ctx.show([a.Statistic, a.Period, a.EvaluationPeriods])}.`);
  t.ok(a.Threshold === 5 && a.ComparisonOperator === 'GreaterThanThreshold', 'It fires above 5', `Use Threshold 5 with GreaterThanThreshold; got ${ctx.show([a.ComparisonOperator, a.Threshold])}.`);
  t.equal(a.TreatMissingData, 'notBreaching', 'Missing data counts as not breaching', 'Set TreatMissingData to notBreaching: no traffic should not page anyone.');
  t.ok(typeof run.value === 'string' && run.value === a.StateValue, `It returns the state (${a.StateValue})`, `Return MetricAlarms[0].StateValue from DescribeAlarms; got ${ctx.show(run.value)}.`);
}
