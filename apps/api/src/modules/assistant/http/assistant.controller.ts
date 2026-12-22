import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../common/http/current-user.decorator.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { JwtAuthGuard } from '../../auth/infrastructure/jwt-auth.guard.js';
import { AssistantService, type AssistantMessageView } from '../application/assistant.service.js';

const askSchema = z.object({
  message: z.string().trim().min(1).max(4_000),
  page: z.string().trim().max(80).nullish(),
  screen: z.string().max(12_000).nullish(),
});

@ApiTags('assistant')
@Controller('assistant')
@UseGuards(JwtAuthGuard)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('messages')
  @ApiOperation({ summary: 'The conversation with the assistant, oldest first' })
  async messages(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ messages: AssistantMessageView[] }> {
    return { messages: await this.assistant.messages(user.userId) };
  }

  @Post('messages')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Ask the assistant; it answers, or does what is asked, and says what it did',
  })
  async ask(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(askSchema)) body: z.infer<typeof askSchema>,
  ): Promise<{ messages: AssistantMessageView[] }> {
    return { messages: await this.assistant.ask(user.userId, body) };
  }

  @Delete('messages')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Start the conversation over' })
  clear(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.assistant.clear(user.userId);
  }
}
