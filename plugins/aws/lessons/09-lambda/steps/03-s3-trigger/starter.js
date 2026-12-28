import { s3, doc } from './aws.mjs';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { PutCommand } from '@aws-sdk/lib-dynamodb';

const TABLE = 'op-lambda-files';

export const handler = async (event) => {
  let processed = 0;
  for (const record of event.Records) {
    const bucket = record.s3.bucket.name;
    const key = record.s3.object.key; // TODO: decode it! "+" means a space

    // TODO: GetObjectCommand → the body as a string → count the data rows

    // TODO: PutCommand into the table
    processed++;
  }
  return { processed };
};
