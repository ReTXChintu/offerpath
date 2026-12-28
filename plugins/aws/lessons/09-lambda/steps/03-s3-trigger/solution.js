import { s3, doc } from './aws.mjs';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { PutCommand } from '@aws-sdk/lib-dynamodb';

const TABLE = 'op-lambda-files';

export const handler = async (event) => {
  let processed = 0;
  for (const record of event.Records) {
    const bucket = record.s3.bucket.name;
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, ' '));

    const obj = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const text = await obj.Body.transformToString();
    const lines = text.split('\n').filter((l) => l.trim() !== '');
    const rows = Math.max(lines.length - 1, 0); // minus the header

    await doc.send(
      new PutCommand({
        TableName: TABLE,
        Item: { key, bucket, rows, processedAt: new Date().toISOString() },
      }),
    );
    console.log(`${key}: ${rows} rows`);
    processed++;
  }
  return { processed };
};
