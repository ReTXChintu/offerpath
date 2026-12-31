import {
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const MinPlan = Reflector.createDecorator<number>();

@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    if (!request.headers['x-plan']) throw new UnauthorizedException();
    request.user = { plan: Number(request.headers['x-plan']) };
    return true;
  }
}

@Injectable()
export class PlanGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const plan = this.reflector.getAllAndOverride(MinPlan, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (plan === undefined) return true;
    return context.switchToHttp().getRequest().user.plan >= plan;
  }
}

@Controller('exports')
@MinPlan(2)
@UseGuards(AuthGuard, PlanGuard)
export class ExportsController {
  @Get('csv')
  csv() {
    return { file: 'jobs.csv' };
  }

  @Get('audit')
  @MinPlan(3)
  audit() {
    return { file: 'audit.csv' };
  }

  @Get('sample')
  @MinPlan(1)
  sample() {
    return { file: 'sample.csv' };
  }
}

@Controller('account')
@UseGuards(AuthGuard, PlanGuard)
export class AccountController {
  @Get()
  account() {
    return { ok: true };
  }
}

@Module({ controllers: [ExportsController, AccountController] })
export class AppModule {}
