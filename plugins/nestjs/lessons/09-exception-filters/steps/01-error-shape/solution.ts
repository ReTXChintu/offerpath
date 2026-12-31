import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  HttpException,
  HttpStatus,
  Logger,
  Module,
  NotFoundException,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { IsInt, IsString } from 'class-validator';

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest();
    const response = host.switchToHttp().getResponse();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let details: string[] = [];

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      message = exception.message;
      const body = exception.getResponse() as { message?: unknown };
      if (Array.isArray(body.message)) {
        message = 'Validation failed';
        details = body.message;
      }
    } else {
      this.logger.error(exception);
    }

    response
      .status(status)
      .json({ code: HttpStatus[status], message, details, path: request.originalUrl });
  }
}

export class CreateJobDto {
  @IsString()
  title!: string;

  @IsInt()
  salary!: number;
}

@Controller('jobs')
export class JobsController {
  @Post()
  create(@Body() dto: CreateJobDto) {
    return dto;
  }

  @Get('9')
  missing() {
    throw new NotFoundException('No such job');
  }

  @Get('crash')
  crash() {
    throw new Error('connect failed: postgres://app:s3cret@db/jobs');
  }
}

@Module({
  controllers: [JobsController],
  providers: [
    { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true }) },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}
