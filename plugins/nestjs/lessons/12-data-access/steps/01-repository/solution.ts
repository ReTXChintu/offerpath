import { Controller, Get, Injectable, Module } from '@nestjs/common';

interface JobRow {
  id: number;
  job_title: string;
  company_name: string;
  closed_at: string | null;
}

/** A stand-in for a database client. */
@Injectable()
export class Db {
  async selectJobs(): Promise<JobRow[]> {
    return [
      { id: 1, job_title: 'Tech lead', company_name: 'Acme', closed_at: null },
      { id: 2, job_title: 'QA engineer', company_name: 'Globex', closed_at: '2026-11-02' },
      { id: 3, job_title: 'Backend developer', company_name: 'Globex', closed_at: null },
    ];
  }
}

export interface Job {
  id: number;
  title: string;
  company: string;
  open: boolean;
}

export abstract class JobsRepository {
  abstract findAll(): Promise<Job[]>;
}

@Injectable()
export class SqlJobsRepository extends JobsRepository {
  constructor(private readonly db: Db) {
    super();
  }

  async findAll() {
    const rows = await this.db.selectJobs();
    return rows.map((row) => ({
      id: row.id,
      title: row.job_title,
      company: row.company_name,
      open: row.closed_at === null,
    }));
  }
}

@Injectable()
export class JobsService {
  constructor(private readonly repository: JobsRepository) {}

  async openJobs() {
    const jobs = await this.repository.findAll();
    return jobs.filter((job) => job.open).sort((a, b) => a.title.localeCompare(b.title));
  }
}

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get('open')
  open() {
    return this.jobs.openJobs();
  }
}

@Module({
  controllers: [JobsController],
  providers: [JobsService, Db, { provide: JobsRepository, useClass: SqlJobsRepository }],
})
export class JobsModule {}
