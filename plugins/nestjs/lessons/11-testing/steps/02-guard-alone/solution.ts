// ==== file: roles.guard.ts ====
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export type Role = 'admin' | 'recruiter' | 'candidate';
export const Roles = Reflector.createDecorator<Role[]>();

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

// ==== file: roles.guard.spec.ts ====
import assert from 'node:assert/strict';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role, Roles, RolesGuard } from './roles.guard';

@Roles(['admin'])
class SampleController {
  inherited() {}

  @Roles(['recruiter'])
  overriding() {}
}

class OpenController {
  anybody() {}
}

function contextFor(controller: Function, method: string, role: Role): ExecutionContext {
  return {
    getClass: () => controller,
    getHandler: () => controller.prototype[method],
    switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
  } as unknown as ExecutionContext;
}

export async function rolesGuardTest() {
  const guard = new RolesGuard(new Reflector());
  const ask = (controller: Function, method: string, role: Role) =>
    guard.canActivate(contextFor(controller, method, role));

  assert.equal(ask(SampleController, 'inherited', 'admin'), true);
  assert.equal(ask(SampleController, 'inherited', 'candidate'), false);
  assert.equal(ask(SampleController, 'overriding', 'recruiter'), true);
  assert.equal(ask(SampleController, 'overriding', 'admin'), false);
  assert.equal(ask(OpenController, 'anybody', 'candidate'), true);
}
