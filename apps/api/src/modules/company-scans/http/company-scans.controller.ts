import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../common/http/current-user.decorator.js';
import { JwtAuthGuard } from '../../auth/infrastructure/jwt-auth.guard.js';
import {
  CompanyScansService,
  type CompanyScanSummary,
  type CompanyScanView,
} from '../application/company-scans.service.js';

/**
 * Read-only: scans are run by the desktop and synced here. Starting a scan,
 * picking jobs and making the referral pack go to the desktop through
 * `POST /desktop/request`. Nothing here applies to a job.
 */
@ApiTags('company-scans')
@Controller('company-scans')
@UseGuards(JwtAuthGuard)
export class CompanyScansController {
  constructor(private readonly scans: CompanyScansService) {}

  @Get()
  @ApiOperation({ summary: "The user's company scans, newest first" })
  list(@CurrentUser() user: AuthenticatedUser): Promise<CompanyScanSummary[]> {
    return this.scans.list(user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One company scan: every role with its match, and the referral pack' })
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<CompanyScanView> {
    return this.scans.get(user.userId, id);
  }
}
