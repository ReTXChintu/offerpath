import { Controller, Get, Inject, Injectable, Module, Post } from '@nestjs/common';

export interface AuditLog {
  write(line: string): void;
}
export const AUDIT_LOG = Symbol('AUDIT_LOG');

@Injectable()
export class MemoryAuditLog implements AuditLog {
  readonly lines: string[] = [];
  write(line: string) {
    this.lines.push(line);
  }
}

@Injectable()
export class OrdersService {
  constructor(@Inject(AUDIT_LOG) private readonly audit: AuditLog) {}

  create() {
    this.audit.write('order created');
    return { ok: true };
  }
}

@Controller()
export class AuditController {
  constructor(
    private readonly orders: OrdersService,
    private readonly log: MemoryAuditLog,
  ) {}

  @Post('orders')
  create() {
    return this.orders.create();
  }

  @Get('audit')
  audit() {
    return this.log.lines;
  }
}

@Module({ controllers: [AuditController], providers: [OrdersService, MemoryAuditLog, { provide: AUDIT_LOG, useExisting: MemoryAuditLog }] })
export class AppModule {}
