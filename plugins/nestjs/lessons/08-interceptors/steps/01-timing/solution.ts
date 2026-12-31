import {
  BadGatewayException,
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  NestInterceptor,
  UseInterceptors,
} from '@nestjs/common';
import { tap } from 'rxjs';

export interface Timing {
  name: string;
  ms: number;
  ok: boolean;
}

@Injectable()
export class Metrics {
  readonly timings: Timing[] = [];
  record(timing: Timing) {
    this.timings.push(timing);
  }
}

@Injectable()
export class TimingInterceptor implements NestInterceptor {
  constructor(private readonly metrics: Metrics) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const name = `${context.getClass().name}.${context.getHandler().name}`;
    const start = performance.now();
    const record = (ok: boolean) =>
      this.metrics.record({ name, ms: performance.now() - start, ok });
    return next.handle().pipe(tap({ next: () => record(true), error: () => record(false) }));
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Controller('jobs')
@UseInterceptors(TimingInterceptor)
export class JobsController {
  @Get('slow')
  async slow() {
    await wait(60);
    return { jobs: 3 };
  }

  @Get('broken')
  async broken() {
    await wait(30);
    throw new BadGatewayException('The job board did not answer');
  }
}

@Module({ controllers: [JobsController], providers: [Metrics] })
export class AppModule {}
