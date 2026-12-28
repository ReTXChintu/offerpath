const BUCKET = 'op-lambda-uploads';
const TABLE = 'op-lambda-files';
const KEY = 'uploads/march report.csv';

export async function setup(ctx) {
  await ctx.createBucket(BUCKET);
  await ctx.putObject(BUCKET, KEY, 'id,amount\n1,10\n2,20\n3,30\n', 'text/csv');
  await ctx.createTable(TABLE, 'key');
}

const EVENTS = [
  {
    name: 'S3 ObjectCreated:Put',
    event: {
      Records: [
        {
          eventVersion: '2.1',
          eventSource: 'aws:s3',
          awsRegion: 'us-east-1',
          eventTime: '2026-12-23T10:00:00.000Z',
          eventName: 'ObjectCreated:Put',
          s3: {
            s3SchemaVersion: '1.0',
            bucket: { name: BUCKET, arn: `arn:aws:s3:::${BUCKET}` },
            object: { key: 'uploads/march+report.csv', size: 27, eTag: 'abc' },
          },
        },
      ],
    },
  },
];

export default async function check(ctx, t) {
  const mod = await ctx.load(['handler']);
  if (!mod) return;
  const [inv] = await ctx.invoke(mod.handler, EVENTS);
  t.ok(!inv.error, 'The handler finishes without an error', `The handler threw: ${inv.error}. NoSuchKey? Decode the key: "+" means a space.`);
  const item = await ctx.getItem(TABLE, { key: KEY });
  if (!t.ok(item, `An item with the decoded key "${KEY}" was saved`, `There is no item with the key "${KEY}" in ${TABLE}. Save the DECODED key.`)) return;
  t.equal(item.rows, 3, 'rows is 3 (the header is not counted)', `Expected 3 data rows, got ${ctx.show(item.rows)}. Skip the header and empty lines.`);
  t.ok(item.bucket === BUCKET && typeof item.processedAt === 'string', 'bucket and processedAt are saved', 'Save the bucket name and processedAt too.');
  t.equal(inv.result, { processed: 1 }, 'It returns { processed: 1 }');
}
