import { AsyncLocalStorage } from 'node:async_hooks';
import {
  Controller,
  Get,
  Inject,
  Injectable,
  MiddlewareConsumer,
  Module,
  NestMiddleware,
  NestModule,
  Scope,
} from '@nestjs/common';
import { REQUEST } from '@nestjs/core';

@Injectable({ scope: Scope.REQUEST })
export class RequestContext {
  constructor(@Inject(REQUEST) private readonly request: { headers: Record<string, string> }) {}

  get requestId(): string {
    return this.request.headers['x-request-id'];
  }
}

@Injectable()
export class ContextMiddleware implements NestMiddleware {
  use(request: { headers: Record<string, string> }, response: unknown, next: () => void) {
    next();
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
