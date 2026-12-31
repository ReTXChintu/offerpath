import {
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  NestInterceptor,
  NotFoundException,
  RequestTimeoutException,
  UseInterceptors,
} from '@nestjs/common';
import { TimeoutError, catchError, timeout } from 'rxjs';

export const limitMs = 250;

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      timeout(limitMs),
      catchError((error) => {
        if (error instanceof TimeoutError) throw new RequestTimeoutException();
        throw error;
      }),
    );
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Controller('jobs')
@UseInterceptors(TimeoutInterceptor)
export class JobsController {
  @Get('fast')
  async fast() {
    await wait(5);
    return { ok: true };
  }

  @Get('slow')
  async slow() {
    await wait(1000);
    return { ok: true };
  }

  @Get('missing')
  missing() {
    throw new NotFoundException('No such job');
  }
}

@Module({ controllers: [JobsController] })
export class AppModule {}
