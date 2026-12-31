import {
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';

export const Public = Reflector.createDecorator<void, boolean>({ transform: () => true });

@Injectable()
export class TokenService {
  isValid(token: string | undefined) {
    return token === 'Bearer good';
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride(Public, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const { headers } = context.switchToHttp().getRequest();
    if (!this.tokens.isValid(headers.authorization)) throw new UnauthorizedException();
    return true;
  }
}

@Controller('jobs')
export class JobsController {
  @Get()
  jobs() {
    return ['Backend developer'];
  }
}

@Controller('reports')
export class ReportsController {
  @Get()
  reports() {
    return { salaries: [1200000, 1500000] };
  }
}

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  health() {
    return { ok: true };
  }
}

@Module({
  controllers: [JobsController, ReportsController, HealthController],
  providers: [TokenService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
