// Usage: DATABASE_URL=... node scripts/seed.js
import { bootstrap } from '../src/bootstrap.js';
import { seedDemo } from '../src/seed-demo.js';
import { pool } from '../src/db/index.js';

await bootstrap();
await seedDemo();
await pool.end();
