import {
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export type Role = 'admin' | 'recruiter' | 'candidate';
export const Roles = Reflector.createDecorator<Role[]>();

@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const { 'x-user': name, 'x-role': role } = request.headers;
    if (!name) throw new UnauthorizedException();
    request.user = { name, role };
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride(Roles, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles) return true;
    const { user } = context.switchToHttp().getRequest();
    return roles.includes(user.role);
  }
}

@Controller('jobs')
@Roles(['admin'])
@UseGuards(AuthGuard, RolesGuard)
export class JobsController {
  @Delete(':id')
  remove() {
    return { removed: true };
  }

  @Get('stats')
  @Roles(['admin', 'recruiter'])
  stats() {
    return { open: 12 };
  }
}

@Controller('profile')
@UseGuards(AuthGuard, RolesGuard)
export class ProfileController {
  @Get()
  profile() {
    return { ok: true };
  }
}

@Module({ controllers: [JobsController, ProfileController] })
export class AppModule {}
