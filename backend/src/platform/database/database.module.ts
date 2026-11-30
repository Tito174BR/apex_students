import {
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Sequelize } from 'sequelize';

export const DATABASE_SEQUELIZE = Symbol('DATABASE_SEQUELIZE');

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_SEQUELIZE,
      useFactory: () => {
        const connectionString =
          process.env.PROCESS_ROLE === 'worker'
            ? process.env.WORKER_DATABASE_URL || process.env.DATABASE_URL
            : process.env.DATABASE_URL;
        if (!connectionString) return null;
        return new Sequelize(connectionString, {
          dialect: 'postgres',
          logging: false,
          pool: {
            max: 10,
            min: 0,
            idle: 30_000,
          },
        });
      },
    },
  ],
  exports: [DATABASE_SEQUELIZE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(
    @Inject(DATABASE_SEQUELIZE)
    private readonly sequelize: Sequelize | null,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await this.sequelize?.close();
  }
}
