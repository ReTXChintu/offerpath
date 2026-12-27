import { Module } from '@nestjs/common';

import { SyncModule } from '../sync/sync.module.js';

import { CompanyScansService } from './application/company-scans.service.js';
import { CompanyScansController } from './http/company-scans.controller.js';

/** Company scans synced from the desktop, for the web and the phone (docs/company-scan.md). */
@Module({
  imports: [SyncModule],
  controllers: [CompanyScansController],
  providers: [CompanyScansService],
})
export class CompanyScansModule {}
