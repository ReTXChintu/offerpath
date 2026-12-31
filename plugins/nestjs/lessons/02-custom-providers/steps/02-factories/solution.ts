import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';

export interface Settings {
  searchUrl: string;
}
export const SETTINGS = Symbol('SETTINGS');
export const settings: Settings = { searchUrl: 'search://local' };

/** A client that must connect before it can be used. */
export class SearchClient {
  private connected = false;
  constructor(readonly url: string) {}

  async connect() {
    await new Promise((resolve) => setTimeout(resolve, 30));
    if (!this.url.startsWith('search://')) throw new Error(`Can't connect to ${this.url}`);
    this.connected = true;
  }

  find(text: string) {
    if (!this.connected) throw new Error('SearchClient is not connected');
    return [`${text} developer`, `senior ${text} developer`];
  }
}

@Injectable()
export class SearchService {
  constructor(private readonly client: SearchClient) {}

  search(text: string) {
    return this.client.find(text);
  }
}

@Controller('search')
export class SearchController {
  constructor(private readonly service: SearchService) {}

  @Get()
  search(@Query('q') q: string) {
    return this.service.search(q);
  }
}

@Module({
  controllers: [SearchController],
  providers: [
    SearchService,
    { provide: SETTINGS, useValue: settings },
    {
      provide: SearchClient,
      inject: [SETTINGS],
      useFactory: async (config: Settings) => {
        const client = new SearchClient(config.searchUrl);
        await client.connect();
        return client;
      },
    },
  ],
})
export class SearchModule {}
