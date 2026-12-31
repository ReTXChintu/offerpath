import { DynamicModule, Module } from '@nestjs/common';

export interface FilesOptions {
  bucket: string;
}
export const FILES_OPTIONS = Symbol('FILES_OPTIONS');
export const folderToken = (name: string) => `Folder:${name}`;

export class Folder {
  constructor(
    private readonly bucket: string,
    private readonly name: string,
  ) {}

  pathOf(file: string) {
    return `${this.bucket}/${this.name}/${file}`;
  }
}

@Module({})
export class FilesModule {
  static forRoot(options: FilesOptions): DynamicModule {
    return {
      module: FilesModule,
      global: true,
      providers: [{ provide: FILES_OPTIONS, useValue: options }],
      exports: [FILES_OPTIONS],
    };
  }

  static forFeature(name: string): DynamicModule {
    return {
      module: FilesModule,
      providers: [
        {
          provide: folderToken(name),
          inject: [FILES_OPTIONS],
          useFactory: (options: FilesOptions) => new Folder(options.bucket, name),
        },
      ],
      exports: [folderToken(name)],
    };
  }
}
