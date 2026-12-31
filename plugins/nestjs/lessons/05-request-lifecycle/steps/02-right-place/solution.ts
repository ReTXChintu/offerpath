import {
  CallHandler,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  NestInterceptor,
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
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly log: AuditLog) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const { user } = context.switchToHttp().getRequest();
    const handler = `${context.getClass().name}.${context.getHandler().name}`;
    return next.handle().pipe(tap(() => this.log.lines.push(`${user} ${handler}`)));
  }
}

@Controller('jobs')
@UseGuards(UserGuard)
@UseInterceptors(AuditInterceptor)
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
export class AppModule {}
