// ==== file: jobs.service.ts ====
import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { CompaniesService } from './companies.service';

@Injectable()
export class JobsService {
  private readonly jobs = [
    { id: '1', companyId: 'acme', title: 'Backend developer' },
    { id: '2', companyId: 'acme', title: 'Tech lead' },
  ];

  constructor(
    @Inject(forwardRef(() => CompaniesService))
    private readonly companies: CompaniesService,
  ) {}

  findOne(id: string) {
    const job = this.jobs.find((j) => j.id === id)!;
    return { title: job.title, company: this.companies.companyName(job.companyId) };
  }

  countFor(companyId: string) {
    return this.jobs.filter((j) => j.companyId === companyId).length;
  }
}

// ==== file: companies.service.ts ====
import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { JobsService } from './jobs.service';

@Injectable()
export class CompaniesService {
  constructor(
    @Inject(forwardRef(() => JobsService))
    private readonly jobs: JobsService,
  ) {}

  companyName(id: string) {
    return id === 'acme' ? 'Acme Ltd' : 'Unknown';
  }

  summary(id: string) {
    return { name: this.companyName(id), openJobs: this.jobs.countFor(id) };
  }
}

// ==== file: app.module.ts ====
import { Controller, Get, Module, Param } from '@nestjs/common';
import { CompaniesService } from './companies.service';
import { JobsService } from './jobs.service';

@Controller()
export class AppController {
  constructor(
    private readonly jobs: JobsService,
    private readonly companies: CompaniesService,
  ) {}

  @Get('jobs/:id')
  job(@Param('id') id: string) {
    return this.jobs.findOne(id);
  }

  @Get('companies/:id')
  company(@Param('id') id: string) {
    return this.companies.summary(id);
  }
}

@Module({ controllers: [AppController], providers: [JobsService, CompaniesService] })
export class AppModule {}
