import { Controller, Get, Inject, Injectable, Module, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';

@Injectable({ scope: Scope.REQUEST })
export class CurrentUser {
  readonly name: string;

  constructor(@Inject(REQUEST) request: { headers: Record<string, string> }) {
    this.name = request.headers['x-user'] ?? 'nobody';
  }
}

@Injectable()
export class Catalogue {
  static built = 0;
  constructor() {
    Catalogue.built += 1;
  }

  async size() {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return 42;
  }
}

@Controller('report')
export class ReportController {
  constructor(
    private readonly user: CurrentUser,
    private readonly catalogue: Catalogue,
  ) {}

  @Get()
  async report() {
    const jobs = await this.catalogue.size();
    return { for: this.user.name, jobs };
  }
}

@Module({ controllers: [ReportController], providers: [CurrentUser, Catalogue] })
export class ReportModule {}
