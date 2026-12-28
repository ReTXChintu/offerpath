import { secrets, ssm } from './aws.mjs';
import { GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { GetParametersByPathCommand, PutParameterCommand } from '@aws-sdk/client-ssm';

export async function main() {
  // TODO 1: GetSecretValueCommand for 'op-ops-db', then parse SecretString

  // TODO 2: GetParametersByPathCommand for '/op-ops/app' (Recursive)

  // TODO 3: PutParameterCommand for '/op-ops/app/API_URL'

  const config = {};
  console.log('config loaded:', config); // careful: what will this print later?
  return config;
}
