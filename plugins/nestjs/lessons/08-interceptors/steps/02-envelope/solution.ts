import {
  CallHandler,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  NestInterceptor,
  NotFoundException,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { map } from 'rxjs';

@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const { headers } = context.switchToHttp().getRequest();
    const requestId = headers['x-request-id'] ?? null;
    return next.handle().pipe(map((value) => ({ data: value ?? null, requestId })));
  }
}

@Controller('jobs')
export class JobsController {
  @Get()
  findAll() {
    return [{ id: 1, title: 'Backend developer' }];
  }

  @Get('missing')
  missing() {
    throw new NotFoundException('No such job');
  }

  @Delete('1')
  remove() {
    // returns nothing
  }
}

@Module({
  controllers: [JobsController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor }],
})
export class AppModule {}
