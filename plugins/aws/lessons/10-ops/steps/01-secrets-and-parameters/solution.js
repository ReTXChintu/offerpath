import { secrets, ssm } from './aws.mjs';
import { GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { GetParametersByPathCommand, PutParameterCommand } from '@aws-sdk/client-ssm';

export async function main() {
  const { SecretString } = await secrets.send(new GetSecretValueCommand({ SecretId: 'op-ops-db' }));
  const dbSecret = JSON.parse(SecretString);

  const { Parameters = [] } = await ssm.send(
    new GetParametersByPathCommand({ Path: '/op-ops/app', Recursive: true, WithDecryption: true }),
  );
  // '/op-ops/app/LOG_LEVEL' → 'LOG_LEVEL'
  const params = Object.fromEntries(Parameters.map((p) => [p.Name.split('/').pop(), p.Value]));

  await ssm.send(
    new PutParameterCommand({
      Name: '/op-ops/app/API_URL',
      Value: 'https://api.example.com',
      Type: 'String',
      Overwrite: true,
    }),
  );

  const config = {
    db: { host: dbSecret.host, port: dbSecret.port, user: dbSecret.username, password: dbSecret.password },
    logLevel: params.LOG_LEVEL,
    newCheckout: params.FEATURE_NEW_CHECKOUT === 'true',
  };

  console.log('config loaded, keys:', Object.keys(config), 'db user:', config.db.user);
  return config;
}
