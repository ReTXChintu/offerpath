import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  PipeTransform,
} from '@nestjs/common';

@Injectable()
export class JobIdPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    // TODO: "JOB-42" → 42
    return value as any;
  }
}

@Controller('jobs')
export class JobsController {
  @Get(':id')
  findOne(@Param('id') id: number) {
    return { id, title: `Job number ${id}` };
  }

  @Delete(':id')
  remove(@Param('id') id: number) {
    return { removed: id };
  }
}

@Module({ controllers: [JobsController] })
export class AppModule {}
