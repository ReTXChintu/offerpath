import { Controller, Inject, Injectable, Module, Param, Post } from '@nestjs/common';

export interface Notifier {
  send(message: string): string;
}
export const NOTIFIER = Symbol('NOTIFIER');

@Injectable()
export class EmailNotifier implements Notifier {
  send(message: string) {
    return `email: ${message}`;
  }
}

@Injectable()
export class ApplicationsService {
  constructor(@Inject(NOTIFIER) private readonly notifier: Notifier) {}

  apply(jobId: string) {
    return { jobId, notified: this.notifier.send(`Applied to job ${jobId}`) };
  }
}

@Controller('jobs')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post(':id/apply')
  apply(@Param('id') id: string) {
    return this.applications.apply(id);
  }
}

@Module({
  controllers: [ApplicationsController],
  providers: [ApplicationsService, { provide: NOTIFIER, useClass: EmailNotifier }],
})
export class ApplicationsModule {}
