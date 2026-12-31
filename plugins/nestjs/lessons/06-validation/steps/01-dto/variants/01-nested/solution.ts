import {
  Body,
  Controller,
  INestApplication,
  Module,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsString, MinLength, ValidateNested } from 'class-validator';

export class QuestionDto {
  @IsString()
  @MinLength(5)
  text!: string;
}

export class CreateQuizDto {
  @IsString()
  title!: string;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => QuestionDto)
  questions!: QuestionDto[];
}

@Controller('quizzes')
export class QuizController {
  @Post()
  create(@Body() dto: CreateQuizDto) {
    return { title: dto.title, count: dto.questions.length };
  }
}

@Module({ controllers: [QuizController] })
export class AppModule {}

export function configure(app: INestApplication) {
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
}
