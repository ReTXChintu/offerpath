import {
  Controller,
  Get,
  INestApplication,
  Injectable,
  Module,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class Database implements OnModuleInit, OnApplicationShutdown {
  state: 'new' | 'open' | 'closed' = 'new';

  onModuleInit() {
    return this.connect();
  }

  onApplicationShutdown() {
    this.state = 'closed';
  }

  private async connect() {
    await wait(80);
    this.state = 'open';
  }

  count() {
    if (this.state !== 'open') throw new Error(`The database is ${this.state}`);
    return 3;
  }
}

@Controller('jobs')
export class JobsController {
  constructor(private readonly db: Database) {}

  @Get('count')
  count() {
    return { count: this.db.count() };
  }

  @Get('report')
  async report() {
    await wait(120); // the app may be told to stop in the middle of this
    return { count: this.db.count() };
  }
}

@Module({ controllers: [JobsController], providers: [Database] })
export class AppModule {}

/** What main.ts does between create() and listen(). */
export function configure(app: INestApplication) {
  app.enableShutdownHooks();
}
