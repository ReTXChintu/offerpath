import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';

export interface Config {
  DATABASE_URL: string;
  PORT: number;
  MAIL_ENABLED: boolean;
}

export function validate(env: Record<string, unknown>): Config {
  const problems: string[] = [];

  const url = String(env.DATABASE_URL ?? '');
  if (!url.startsWith('postgres://')) problems.push('DATABASE_URL must start with postgres://');

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    problems.push('PORT must be a whole number from 1 to 65535');

  const mail = env.MAIL_ENABLED ?? 'false';
  if (mail !== 'true' && mail !== 'false') problems.push('MAIL_ENABLED must be true or false');

  if (problems.length) throw new Error(`Bad configuration: ${problems.join('; ')}`);
  return { DATABASE_URL: url, PORT: port, MAIL_ENABLED: mail === 'true' };
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly config: ConfigService<Config, true>) {}

  @Get()
  settings() {
    return {
      port: this.config.get('PORT', { infer: true }),
      mail: this.config.get('MAIL_ENABLED', { infer: true }),
    };
  }
}

@Module({
  imports: [ConfigModule.forRoot({ ignoreEnvFile: true, validate })],
  controllers: [SettingsController],
})
export class AppModule {}
