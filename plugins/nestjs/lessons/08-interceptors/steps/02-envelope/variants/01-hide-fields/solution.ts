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

function withoutSecrets(value: any) {
  if (value === null || typeof value !== 'object') return value;
  const { passwordHash, resetToken, ...rest } = value;
  return rest;
}

@Injectable()
export class HideSecretsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    return next
      .handle()
      .pipe(map((value) => (Array.isArray(value) ? value.map(withoutSecrets) : withoutSecrets(value))));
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

@Module({
  controllers: [UsersController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: HideSecretsInterceptor }],
})
export class AppModule {}
