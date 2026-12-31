// The clients of this service, signed in with its managed identity. No key anywhere:
// the settings hold three addresses and the client id (you deploy them in the last step).
import { TableClient } from '@azure/data-tables';
import { DefaultAzureCredential } from '@azure/identity';
import { BlobServiceClient } from '@azure/storage-blob';
import { QueueServiceClient } from '@azure/storage-queue';

const { FILES_BLOB_URL, FILES_QUEUE_URL, FILES_TABLE_URL, AZURE_CLIENT_ID } = process.env;
const credential = new DefaultAzureCredential({ managedIdentityClientId: AZURE_CLIENT_ID });

/** The container "uploads". */
export const uploads = new BlobServiceClient(FILES_BLOB_URL, credential).getContainerClient('uploads');
/** The queue "jobs". */
export const jobs = new QueueServiceClient(FILES_QUEUE_URL, credential).getQueueClient('jobs');
/** The table "results". */
export const results = new TableClient(FILES_TABLE_URL, 'results', credential);
