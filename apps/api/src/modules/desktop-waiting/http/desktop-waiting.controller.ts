import { Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../common/http/current-user.decorator.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { JwtAuthGuard } from '../../auth/infrastructure/jwt-auth.guard.js';
import { DesktopWaitingService, type WaitingView } from '../application/desktop-waiting.service.js';

const params = z.object({
  kind: z.enum(['prep', 'mock-report']),
  id: z.string().min(1).max(40),
});

@ApiTags('desktop')
@Controller('desktop/waiting')
@UseGuards(JwtAuthGuard)
export class DesktopWaitingController {
  constructor(private readonly waiting: DesktopWaitingService) {}

  @Get()
  @ApiOperation({ summary: 'AI work kept until the desktop is back' })
  list(@CurrentUser() user: AuthenticatedUser): Promise<WaitingView> {
    return this.waiting.list(user.userId);
  }

  @Post(':kind/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel one item waiting for the desktop' })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(params)) p: z.infer<typeof params>,
  ): Promise<WaitingView> {
    return this.waiting.cancel(user.userId, p.kind, p.id);
  }
}
