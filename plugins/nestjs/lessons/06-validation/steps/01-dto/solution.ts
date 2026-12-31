import {
  Body,
  Controller,
  INestApplication,
  Injectable,
  Module,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class CreateJobDto {
  @IsString()
  @MinLength(3)
  title!: string;

  @IsIn(['junior', 'mid', 'senior'])
  level!: 'junior' | 'mid' | 'senior';

  @IsOptional()
  @IsInt()
  @Min(0)
  salary?: number;
}

@Injectable()
export class JobsService {
  readonly saved: object[] = [];

  save(job: CreateJobDto) {
    this.saved.push({ ...job });
    return { id: this.saved.length, ...job };
  }
}

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Post()
  create(@Body() dto: CreateJobDto) {
    return this.jobs.save(dto);
  }
}

@Module({ controllers: [JobsController], providers: [JobsService] })
export class AppModule {}

/** What main.ts does between create() and listen(). */
export function configure(app: INestApplication) {
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
}
