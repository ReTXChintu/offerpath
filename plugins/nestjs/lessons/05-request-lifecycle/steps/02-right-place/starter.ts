import {
  CallHandler,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  MiddlewareConsumer,
  Module,
  NestInterceptor,
  NestMiddleware,
  NestModule,
  NotFoundException,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { tap } from 'rxjs';

@Injectable()
export class AuditLog {
  readonly lines: string[] = [];
}

@Injectable()
export class UserGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    request.user = request.headers['x-user'];
    return Boolean(request.user);
  }
}

@Injectable()
export class AuditMiddleware implements NestMiddleware {
  constructor(private readonly log: AuditLog) {}

  use(request: any, response: unknown, next: () => void) {
    this.log.lines.push(`${request.user} ${request.method}`);
    next();
  }
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly log: AuditLog) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    // TODO: after the handler, add "<user> <Controller>.<method>"
    return next.handle();
  }
}

@Controller('jobs')
@UseGuards(UserGuard)
export class JobsController {
  @Get()
  findAll() {
    return ['Backend developer'];
  }

  @Get('missing')
  findMissing() {
    throw new NotFoundException('No such job');
  }
}

@Module({ controllers: [JobsController], providers: [AuditLog] })
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuditMiddleware).forRoutes(JobsController);
  }
}
