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
    // TODO
    return next.handle();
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

@Module({ controllers: [JobsController] })
export class AppModule {}
