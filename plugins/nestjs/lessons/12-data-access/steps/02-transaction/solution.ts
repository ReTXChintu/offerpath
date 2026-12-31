import { ConflictException, Controller, Injectable, Module, Param, Post } from '@nestjs/common';

type Tables = { applications: { jobId: string }[]; places: Record<string, number> };

/** What repositories write through: the database itself, or one transaction. */
export interface Client {
  tables: Tables;
}

/** A small in-memory database: a transaction works on a copy, and keeps it only on success. */
@Injectable()
export class Db implements Client {
  tables: Tables = { applications: [], places: { '1': 2, '2': 0 } };

  async transaction<T>(work: (tx: Client) => Promise<T>): Promise<T> {
    const tx: Client = { tables: structuredClone(this.tables) };
    const result = await work(tx); // when this throws, the copy is forgotten
    this.tables = tx.tables;
    return result;
  }
}

@Injectable()
export class ApplicationsRepository {
  constructor(private readonly db: Db) {}

  async insert(jobId: string, client: Client = this.db) {
    client.tables.applications.push({ jobId });
  }
}

@Injectable()
export class PlacesRepository {
  constructor(private readonly db: Db) {}

  async takeOne(jobId: string, client: Client = this.db) {
    if (!client.tables.places[jobId]) throw new ConflictException('No places left');
    client.tables.places[jobId] -= 1;
  }
}

@Injectable()
export class Mailer {
  readonly sent: string[] = [];
  async send(text: string) {
    this.sent.push(text);
  }
}

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly db: Db,
    private readonly applications: ApplicationsRepository,
    private readonly places: PlacesRepository,
    private readonly mailer: Mailer,
  ) {}

  async apply(jobId: string) {
    await this.db.transaction(async (tx) => {
      await this.applications.insert(jobId, tx);
      await this.places.takeOne(jobId, tx);
    });
    await this.mailer.send(`Applied to job ${jobId}`);
    return { jobId };
  }
}

@Controller('jobs')
export class JobsController {
  constructor(private readonly service: ApplicationsService) {}

  @Post(':id/apply')
  apply(@Param('id') id: string) {
    return this.service.apply(id);
  }
}

@Module({
  controllers: [JobsController],
  providers: [Db, ApplicationsRepository, PlacesRepository, Mailer, ApplicationsService],
})
export class AppModule {}
