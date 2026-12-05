import bcrypt from 'bcryptjs';
import { applySchema, insert, one } from './db/index.js';
import { config } from './config.js';
import { seedDemo } from './seed-demo.js';

export async function bootstrap() {
  await applySchema();
  const admin = await one(`SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1`);
  if (!admin) {
    await insert('users', {
      fullName: 'System Administrator',
      email: config.adminEmail,
      role: 'ADMIN',
      status: 'ACTIVE',
      passwordHash: await bcrypt.hash(config.adminPassword, 10),
    });
    console.log(`Created admin account ${config.adminEmail}`);
  }
  if (config.seedDemo) await seedDemo();
}
