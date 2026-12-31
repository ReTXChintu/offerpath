import {
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Module,
  UnauthorizedException,
  UseGuards,
  createParamDecorator,
} from '@nestjs/common';
import { createHmac } from 'node:crypto';

export interface User {
  id: string;
  name: string;
}

/** A small stand-in for JwtService: a signed payload with an expiry time. */
@Injectable()
export class TokenService {
  private signature(body: string) {
    return createHmac('sha256', 'lesson-secret').update(body).digest('base64url');
  }

  sign(user: User, seconds = 60) {
    const payload = { ...user, exp: Date.now() + seconds * 1000 };
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${body}.${this.signature(body)}`;
  }

  /** The user in the token; throws when it is not valid any more, or never was. */
  verify(token: string): User {
    const [body, signature] = token.split('.');
    if (signature !== this.signature(body)) throw new Error('bad signature');
    const { exp, ...user } = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (exp < Date.now()) throw new Error('token expired');
    return user;
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Missing bearer token');
    try {
      request.user = this.tokens.verify(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    return true;
  }
}

export const CurrentUser = createParamDecorator((data: unknown, context: ExecutionContext) => {
  return context.switchToHttp().getRequest().user;
});

@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  @Get()
  me(@CurrentUser() user: User) {
    return { user };
  }
}

@Module({ controllers: [MeController], providers: [TokenService] })
export class AppModule {}
