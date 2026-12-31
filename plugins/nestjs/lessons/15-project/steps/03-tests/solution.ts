// ==== file: app.ts ====
import {
  ArgumentsHost,
  Body,
  CallHandler,
  CanActivate,
  Catch,
  Controller,
  ExceptionFilter,
  ExecutionContext,
  Get,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Module,
  NestInterceptor,
  Param,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { IsIn, IsString, MinLength } from 'class-validator';
import { map } from 'rxjs';

export const STATUSES = ['saved', 'applied', 'interview', 'offer', 'rejected'] as const;
export type Status = (typeof STATUSES)[number];

const MOVES: Record<Status, Status[]> = {
  saved: ['applied', 'rejected'],
  applied: ['interview', 'rejected'],
  interview: ['offer', 'rejected'],
  offer: [],
  rejected: [],
};

export interface Application {
  id: string;
  ownerId: string;
  company: string;
  role: string;
  status: Status;
}

export class ApplicationNotFoundError extends Error {}
export class InvalidMoveError extends Error {}

export class CreateApplicationDto {
  @IsString()
  @MinLength(2)
  company!: string;

  @IsString()
  @MinLength(2)
  role!: string;
}

export class MoveDto {
  @IsIn(STATUSES)
  status!: Status;
}

@Injectable()
export class ApplicationsService {
  private readonly items: Application[] = [];

  create(ownerId: string, dto: CreateApplicationDto) {
    const application: Application = {
      id: String(this.items.length + 1),
      ownerId,
      company: dto.company,
      role: dto.role,
      status: 'saved',
    };
    this.items.push(application);
    return application;
  }

  list(ownerId: string) {
    return this.items.filter((item) => item.ownerId === ownerId);
  }

  move(ownerId: string, id: string, status: Status) {
    const found = this.items.find((item) => item.id === id && item.ownerId === ownerId);
    if (!found) throw new ApplicationNotFoundError(`No application ${id}`);
    if (!MOVES[found.status].includes(status))
      throw new InvalidMoveError(`Can't move from ${found.status} to ${status}`);
    found.status = status;
    return found;
  }
}

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post()
  create(@Req() request: { userId: string }, @Body() dto: CreateApplicationDto) {
    return this.applications.create(request.userId, dto);
  }

  @Get()
  list(@Req() request: { userId: string }) {
    return this.applications.list(request.userId);
  }

  @Patch(':id/status')
  move(@Req() request: { userId: string }, @Param('id') id: string, @Body() dto: MoveDto) {
    return this.applications.move(request.userId, id, dto.status);
  }
}

@Injectable()
export class TokenService {
  private readonly users: Record<string, string> = { 'asha-token': 'asha', 'ravi-token': 'ravi' };

  userOf(token: string): string | null {
    return this.users[token] ?? null;
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    const userId = scheme === 'Bearer' && token ? this.tokens.userOf(token) : null;
    if (!userId) throw new UnauthorizedException('Sign in first');
    request.userId = userId;
    return true;
  }
}

@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'Internal server error';

    if (exception instanceof ApplicationNotFoundError) {
      status = HttpStatus.NOT_FOUND;
      code = 'NOT_FOUND';
      message = exception.message;
    } else if (exception instanceof InvalidMoveError) {
      status = HttpStatus.CONFLICT;
      code = 'INVALID_MOVE';
      message = exception.message;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = HttpStatus[status];
      message = exception.message;
    } else {
      this.logger.error(exception);
    }

    host.switchToHttp().getResponse().status(status).json({ error: { code, message } });
  }
}

@Module({
  controllers: [ApplicationsController],
  providers: [
    ApplicationsService,
    TokenService,
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}

// ==== file: app.spec.ts ====
import assert from 'node:assert/strict';
import type { Agent } from 'supertest';

const asha = { Authorization: 'Bearer asha-token' };
const ravi = { Authorization: 'Bearer ravi-token' };

export async function apiTest(http: Agent) {
  const created = await http
    .post('/applications')
    .set(asha)
    .send({ company: 'Acme', role: 'Backend developer' });
  assert.equal(created.status, 201);
  const { id } = created.body.data;

  // Nobody gets in without a token.
  assert.equal((await http.get('/applications')).status, 401);

  // Asha sees her own application, and Ravi sees nothing of it.
  const hers = await http.get('/applications').set(asha);
  assert.deepEqual(
    hers.body.data.map((item: { id: string }) => item.id),
    [id],
  );
  assert.deepEqual((await http.get('/applications').set(ravi)).body.data, []);
  const his = await http.patch(`/applications/${id}/status`).set(ravi).send({ status: 'applied' });
  assert.equal(his.status, 404);

  // Bad input is refused.
  const short = await http.post('/applications').set(asha).send({ company: 'Acme', role: 'X' });
  assert.equal(short.status, 400);

  // One step at a time.
  const move = (status: string) =>
    http.patch(`/applications/${id}/status`).set(asha).send({ status });
  assert.equal((await move('applied')).status, 200);
  const skipped = await move('offer');
  assert.equal(skipped.status, 409);
  assert.equal(skipped.body.error.code, 'INVALID_MOVE');
}
