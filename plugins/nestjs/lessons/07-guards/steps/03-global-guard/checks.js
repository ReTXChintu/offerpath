import { Controller, Get, Module } from '@nestjs/common';

export default async function check(ctx, t) {
  const { AppModule, Public } = ctx.load('AppModule', 'Public', 'AuthGuard');

  @Controller('new')
  class NewController {
    @Get() anything() {
      return 'open?';
    }
  }
  @Controller('about')
  @Public()
  class AboutController {
    @Get() about() {
      return 'about us';
    }
  }
  @Module({ imports: [AppModule], controllers: [NewController, AboutController] })
  class WithNewRoutes {}

  const { http } = await ctx.app(WithNewRoutes);
  t.status(await http.get('/reports'), 401, 'GET /reports is closed now');
  t.status(await http.get('/reports').set('Authorization', 'Bearer good'), 200, 'With a token it answers');
  t.status(await http.get('/jobs'), 401, 'GET /jobs is still closed');
  t.status(await http.get('/jobs').set('Authorization', 'Bearer good'), 200, 'GET /jobs answers with a token');
  t.status(await http.get('/health'), 200, 'GET /health needs no token');
  t.status(await http.get('/new'), 401, 'A controller somebody adds later is closed too');
  t.status(await http.get('/about'), 200, '@Public on a whole controller opens it', 'Look for the decorator on the handler and on the class.');
}
