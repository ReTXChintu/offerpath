import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';

export interface Config {
  DATABASE_URL: string;
  PORT: number;
  MAIL_ENABLED: boolean;
}

export function validate(env: Record<string, unknown>): Config {
  // TODO: check, convert, and report every problem at once
  return env as any;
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
  imports: [ConfigModule.forRoot({ ignoreEnvFile: true })],
  controllers: [SettingsController],
})
export class AppModule {}
