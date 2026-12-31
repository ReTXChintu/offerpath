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
    // TODO: the options, visible in every module
    return { module: FilesModule };
  }

  static forFeature(name: string): DynamicModule {
    // TODO: a Folder under folderToken(name)
    return { module: FilesModule };
  }
}
