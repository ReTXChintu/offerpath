import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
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
  /** Propose the reply's actions; each waits for Confirm (the desktop and web panels). */
  confirm: z.boolean().optional(),
});

const decideSchema = z.object({ decision: z.enum(['confirm', 'cancel']) });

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

  @Post('messages/:id/actions/:index')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm (run) or cancel one action the assistant proposed; decided once',
  })
  async decide(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('index', ParseIntPipe) index: number,
    @Body(new ZodValidationPipe(decideSchema)) body: z.infer<typeof decideSchema>,
  ): Promise<{ message: AssistantMessageView }> {
    return { message: await this.assistant.decide(user.userId, id, index, body.decision) };
  }

  @Delete('messages')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Start the conversation over' })
  clear(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.assistant.clear(user.userId);
  }
}
