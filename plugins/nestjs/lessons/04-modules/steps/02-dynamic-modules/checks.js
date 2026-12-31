import { Controller, Get, Inject, Injectable, Module } from '@nestjs/common';

export default async function check(ctx, t) {
  const { FilesModule, FILES_OPTIONS, folderToken } = ctx.load('FilesModule', 'FILES_OPTIONS', 'folderToken');

  @Injectable()
  class UsesOptions {
    constructor(@Inject(FILES_OPTIONS) options) {
      this.options = options;
    }
  }
  @Module({ providers: [UsesOptions] })
  class OtherModule {}
  const root = await ctx.testing({ imports: [FilesModule.forRoot({ bucket: 'acme' }), OtherModule] });
  t.equal(
    root.get(UsesOptions, { strict: false }).options,
    { bucket: 'acme' },
    'forRoot: a module that imports nothing can inject the options',
  );

  @Controller('cv')
  class CvController {
    constructor(@Inject(folderToken('cv')) folder) {
      this.folder = folder;
    }
    @Get() path() {
      return { path: this.folder.pathOf('asha.pdf') };
    }
  }
  @Module({ imports: [FilesModule.forFeature('cv')], controllers: [CvController] })
  class CvModule {}

  @Controller('photos')
  class PhotoController {
    constructor(@Inject(folderToken('photos')) folder) {
      this.folder = folder;
    }
    @Get() path() {
      return { path: this.folder.pathOf('asha.png') };
    }
  }
  @Module({ imports: [FilesModule.forFeature('photos')], controllers: [PhotoController] })
  class PhotoModule {}

  const { http } = await ctx.app({ imports: [FilesModule.forRoot({ bucket: 'acme' }), CvModule, PhotoModule] });
  t.equal((await http.get('/cv')).body, { path: 'acme/cv/asha.pdf' }, 'forFeature("cv") gives the cv folder');
  t.equal((await http.get('/photos')).body, { path: 'acme/photos/asha.png' }, 'forFeature("photos") gives its own folder');

  const other = await ctx.app({ imports: [FilesModule.forRoot({ bucket: 'globex' }), CvModule] }, { quiet: true });
  t.equal((await other.http.get('/cv')).body, { path: 'globex/cv/asha.pdf' }, 'Another app with another bucket is separate');

  @Module({ imports: [FilesModule.forFeature('cv')], controllers: [PhotoController] })
  class NosyModule {}
  const nosy = await ctx.attempt(() => ctx.testing({ imports: [FilesModule.forRoot({ bucket: 'acme' }), PhotoModule, NosyModule] }));
  t.ok(
    nosy.error,
    'A module can’t inject a folder it didn’t ask for',
    'A module that asked only for "cv" could inject "photos". Only the options should be global, not the folders.',
  );
}
