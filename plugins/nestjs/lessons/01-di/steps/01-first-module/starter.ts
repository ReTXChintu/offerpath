import { Controller, Get, Injectable, Module, Param } from '@nestjs/common';

@Injectable()
export class JobsService {
  private readonly jobs = [
    { id: '1', title: 'Backend developer' },
    { id: '2', title: 'Full-stack developer' },
  ];

  findAll() {
    return this.jobs;
  }

  findOne(id: string) {
    return this.jobs.find((job) => job.id === id);
  }
}

@Controller('jobs')
export class JobsController {
  // Nobody can replace this one.
  private readonly jobs = new JobsService();

  @Get()
  findAll() {
    return this.jobs.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.jobs.findOne(id);
  }
}

@Module({ controllers: [JobsController] })
export class JobsModule {}
