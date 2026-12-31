import {
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  Headers,
  Injectable,
  Module,
  NestInterceptor,
  Post,
  Query,
  ServiceUnavailableException,
  UseInterceptors,
} from '@nestjs/common';
import { of, tap } from 'rxjs';

export const ttlMs = 600;

@Injectable()
export class CacheInterceptor implements NestInterceptor {
  private readonly entries = new Map<string, { value: unknown; expires: number }>();

  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest();
    if (request.method !== 'GET') return next.handle();

    const key = `${request.headers['x-user']} ${request.originalUrl}`;
    const hit = this.entries.get(key);
    if (hit && hit.expires > Date.now()) return of(hit.value);

    return next
      .handle()
      .pipe(tap((value) => this.entries.set(key, { value, expires: Date.now() + ttlMs })));
  }
}

/** How often each handler really ran. */
export const calls = { list: 0, broken: 0, create: 0 };

@Controller('saved-jobs')
@UseInterceptors(CacheInterceptor)
export class SavedJobsController {
  @Get()
  list(@Headers('x-user') user: string, @Query('sort') sort = 'date') {
    calls.list += 1;
    return { user, sort };
  }

  @Get('broken')
  broken() {
    calls.broken += 1;
    throw new ServiceUnavailableException();
  }

  @Post()
  create() {
    calls.create += 1;
    return { id: calls.create };
  }
}

@Module({ controllers: [SavedJobsController] })
export class AppModule {}
