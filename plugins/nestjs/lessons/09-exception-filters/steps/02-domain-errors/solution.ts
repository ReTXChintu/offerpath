import {
  ArgumentsHost,
  Catch,
  Controller,
  ExceptionFilter,
  HttpStatus,
  Injectable,
  Module,
  Param,
  Post,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

export abstract class DomainError extends Error {}
export class JobNotFoundError extends DomainError {}
export class AlreadyAppliedError extends DomainError {}
export class JobClosedError extends DomainError {}

@Injectable()
export class ApplicationsService {
  private readonly applied = new Set<string>();

  apply(jobId: string) {
    if (jobId === 'crash') throw new TypeError('x is undefined');
    if (jobId === 'closed') throw new JobClosedError('This job takes no more applications');
    if (!['1', '2'].includes(jobId)) throw new JobNotFoundError(`There is no job ${jobId}`);
    if (this.applied.has(jobId)) throw new AlreadyAppliedError(`Already applied to job ${jobId}`);
    this.applied.add(jobId);
    return { jobId };
  }
}

function statusOf(error: DomainError) {
  if (error instanceof JobNotFoundError) return HttpStatus.NOT_FOUND;
  if (error instanceof AlreadyAppliedError) return HttpStatus.CONFLICT;
  return HttpStatus.UNPROCESSABLE_ENTITY;
}

@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse();
    response.status(statusOf(error)).json({ message: error.message });
  }
}

@Controller('jobs')
export class JobsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post(':id/apply')
  apply(@Param('id') id: string) {
    return this.applications.apply(id);
  }
}

@Module({
  controllers: [JobsController],
  providers: [ApplicationsService, { provide: APP_FILTER, useClass: DomainErrorFilter }],
})
export class AppModule {}
