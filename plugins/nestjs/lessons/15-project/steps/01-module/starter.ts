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
  // TODO
}

export class ListApplicationsDto {
  // TODO
}

@Injectable()
export class ApplicationsService {
  // TODO: create and list
}

@Controller('applications')
export class ApplicationsController {
  // TODO: POST and GET
}

@Module({})
export class ApplicationsModule {}
