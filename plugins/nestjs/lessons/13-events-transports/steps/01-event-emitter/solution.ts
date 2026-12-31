import { Controller, Injectable, Module, Param, Post } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule, OnEvent } from '@nestjs/event-emitter';

export class ApplicationSentEvent {
  constructor(readonly jobId: string) {}
}

@Injectable()
export class MailService {
  readonly sent: string[] = [];

  @OnEvent('application.sent')
  async onSent(event: ApplicationSentEvent) {
    await new Promise((resolve) => setTimeout(resolve, 400)); // mail is slow
    if (event.jobId === 'bad') throw new Error('The mail server said no');
    this.sent.push(event.jobId);
  }
}

@Injectable()
export class StatsService {
  count = 0;

  @OnEvent('application.sent')
  onSent(event: ApplicationSentEvent) {
    this.count += 1;
  }
}

@Injectable()
export class ApplicationsService {
  constructor(private readonly events: EventEmitter2) {}

  async apply(jobId: string) {
    this.events.emit('application.sent', new ApplicationSentEvent(jobId));
    return { jobId };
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
  imports: [EventEmitterModule.forRoot()],
  controllers: [JobsController],
  providers: [ApplicationsService, MailService, StatsService],
})
export class AppModule {}
