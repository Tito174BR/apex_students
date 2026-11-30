import { migrate } from './migrate.js';

await migrate();
await import('../../main.js');
