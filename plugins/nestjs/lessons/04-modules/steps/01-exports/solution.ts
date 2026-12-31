import { Body, Controller, Get, Injectable, Module, Post } from '@nestjs/common';

@Injectable()
export class MailService {
  private readonly sent: string[] = [];

  send(to: string) {
    this.sent.push(to);
  }

  count() {
    return this.sent.length;
  }
}

@Controller('mail')
export class MailController {
  constructor(private readonly mail: MailService) {}

  @Get('sent')
  sent() {
    return { count: this.mail.count() };
  }
}

@Module({ controllers: [MailController], providers: [MailService], exports: [MailService] })
export class MailModule {}

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly mail: MailService) {}

  @Post()
  apply(@Body() body: { email: string }) {
    this.mail.send(body.email);
    return { applied: true };
  }
}

@Module({ imports: [MailModule], controllers: [ApplicationsController] })
export class ApplicationsModule {}

@Module({ imports: [MailModule, ApplicationsModule] })
export class AppModule {}
