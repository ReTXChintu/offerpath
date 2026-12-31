import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Post,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export const STATUSES = ['saved', 'applied', 'interview', 'offer', 'rejected'] as const;
export type Status = (typeof STATUSES)[number];

export interface Application {
  id: string;
  company: string;
  role: string;
  status: Status;
}

export abstract class ApplicationsRepository {
  abstract save(application: Application): Promise<void>;
  abstract findAll(): Promise<Application[]>;
}

@Injectable()
export class InMemoryApplicationsRepository extends ApplicationsRepository {
  private readonly items = new Map<string, Application>();

  async save(application: Application) {
    this.items.set(application.id, application);
  }

  async findAll() {
    return [...this.items.values()];
  }
}

export class CreateApplicationDto {
  @IsString()
  @MinLength(2)
  company!: string;

  @IsString()
  @MinLength(2)
  role!: string;
}

export class ListApplicationsDto {
  @IsOptional()
  @IsIn(STATUSES)
  status?: Status;
}

@Injectable()
export class ApplicationsService {
  private lastId = 0;

  constructor(private readonly repository: ApplicationsRepository) {}

  async create({ company, role }: CreateApplicationDto): Promise<Application> {
    this.lastId += 1;
    const application: Application = { id: String(this.lastId), company, role, status: 'saved' };
    await this.repository.save(application);
    return application;
  }

  async list(status?: Status) {
    const all = await this.repository.findAll();
    return status ? all.filter((application) => application.status === status) : all;
  }
}

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post()
  create(@Body() dto: CreateApplicationDto) {
    return this.applications.create(dto);
  }

  @Get()
  list(@Query() query: ListApplicationsDto) {
    return this.applications.list(query.status);
  }
}

@Module({
  controllers: [ApplicationsController],
  providers: [
    ApplicationsService,
    { provide: ApplicationsRepository, useClass: InMemoryApplicationsRepository },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    },
  ],
})
export class ApplicationsModule {}
