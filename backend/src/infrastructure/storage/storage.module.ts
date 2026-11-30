import { Global, Module } from '@nestjs/common';
import { OBJECT_STORAGE } from '../../core/ports/object-storage.js';
import { loadObjectStorageConfig } from '../../platform/config/object-storage-config.js';
import { S3ObjectStorage } from './s3-object-storage.js';

@Global()
@Module({
  providers: [
    {
      provide: OBJECT_STORAGE,
      useFactory: () => {
        const config = loadObjectStorageConfig();
        return config ? new S3ObjectStorage(config) : null;
      },
    },
  ],
  exports: [OBJECT_STORAGE],
})
export class StorageModule {}
