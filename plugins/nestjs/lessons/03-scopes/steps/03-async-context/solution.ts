import { AsyncLocalStorage } from 'node:async_hooks';
import {
  Controller,
  Get,
  Injectable,
  MiddlewareConsumer,
  Module,
  NestMiddleware,
  NestModule,
} from '@nestjs/common';

@Injectable()
export class RequestContext {
  private readonly storage = new AsyncLocalStorage<{ requestId: string }>();

  run(requestId: string, next: () => void) {
    return this.storage.run({ requestId }, next);
  }

  get requestId(): string {
    return this.storage.getStore()?.requestId ?? 'none';
  }
}

@Injectable()
export class ContextMiddleware implements NestMiddleware {
  constructor(private readonly context: RequestContext) {}

  use(request: { headers: Record<string, string> }, response: unknown, next: () => void) {
    this.context.run(request.headers['x-request-id'], next);
  }
}

@Injectable()
export class InvoiceService {
  static built = 0;
  constructor(private readonly context: RequestContext) {
    InvoiceService.built += 1; // imagine templates being loaded here
  }

  async create() {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { requestId: this.context.requestId };
  }
}

@Controller('invoices')
export class InvoiceController {
  constructor(private readonly invoices: InvoiceService) {}

  @Get()
  create() {
    return this.invoices.create();
  }
}

@Module({
  controllers: [InvoiceController],
  providers: [RequestContext, InvoiceService],
})
export class InvoiceModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(ContextMiddleware).forRoutes(InvoiceController);
  }
}
