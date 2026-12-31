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
    const match = /^JOB-(\d+)$/i.exec(value);
    if (!match) throw new BadRequestException('id must look like JOB-42');
    return Number(match[1]);
  }
}

@Controller('jobs')
export class JobsController {
  @Get(':id')
  findOne(@Param('id', JobIdPipe) id: number) {
    return { id, title: `Job number ${id}` };
  }

  @Delete(':id')
  remove(@Param('id', JobIdPipe) id: number) {
    return { removed: id };
  }
}

@Module({ controllers: [JobsController] })
export class AppModule {}
