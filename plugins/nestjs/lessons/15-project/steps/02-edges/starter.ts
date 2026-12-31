// ==== file: applications.ts ====
import { Body, Controller, Get, Injectable, Param, Patch, Post, Req } from '@nestjs/common';
import { IsIn, IsString, MinLength } from 'class-validator';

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

// ==== file: edges.ts ====
import {
  ArgumentsHost,
  CallHandler,
  CanActivate,
  Catch,
  ExceptionFilter,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NestInterceptor,
  UnauthorizedException,
} from '@nestjs/common';
import { map } from 'rxjs';
import { ApplicationNotFoundError, InvalidMoveError } from './applications';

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
    // TODO
    return true;
  }
}

@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    // TODO
    return next.handle();
  }
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    // TODO
  }
}

// ==== file: app.module.ts ====
import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ApplicationsController, ApplicationsService } from './applications';
import { AuthGuard, EnvelopeInterceptor, ErrorFilter, TokenService } from './edges';

@Module({
  controllers: [ApplicationsController],
  providers: [
    ApplicationsService,
    TokenService,
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    },
    // TODO: the guard, the interceptor and the filter
  ],
})
export class AppModule {}
