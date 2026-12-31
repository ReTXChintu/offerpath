import {
  Controller,
  Get,
  INestApplication,
  Module,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class ListJobsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;
}

@Controller('jobs')
export class JobsController {
  @Get()
  list(@Query() query: ListJobsDto) {
    const { page, limit } = query;
    return { page, limit, skip: (page - 1) * limit };
  }
}

@Module({ controllers: [JobsController] })
export class AppModule {}

export function configure(app: INestApplication) {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
}
