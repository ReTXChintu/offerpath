import {
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  NestInterceptor,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { map } from 'rxjs';

export const users = [
  { id: 1, name: 'Asha', passwordHash: 'x1', resetToken: 'r1' },
  { id: 2, name: 'Ravi', passwordHash: 'x2', resetToken: null },
];

@Injectable()
export class HideSecretsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    // TODO
    return next.handle();
  }
}

@Controller('users')
export class UsersController {
  @Get()
  all() {
    return users;
  }

  @Get('first')
  first() {
    return users[0];
  }

  @Get('count')
  count() {
    return `${users.length} users`;
  }
}

@Module({ controllers: [UsersController] })
export class AppModule {}
