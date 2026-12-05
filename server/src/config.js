import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  port: Number(process.env.PORT) || 4000,
  isProd: process.env.NODE_ENV === 'production',
  databaseUrl: process.env.DATABASE_URL || 'postgres://localhost:5432/carelink',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  clientDist: path.resolve(here, '../../client/dist'),
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@carelink.test').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'Admin123!',
  seedDemo: process.env.SEED_DEMO === 'true',
  demoDeviceToken: process.env.DEMO_DEVICE_TOKEN || 'demo-station-1-token',
  vapidPublic: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivate: process.env.VAPID_PRIVATE_KEY || '',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@carelink.test',
};

if (config.isProd && config.jwtSecret === 'dev-only-secret-change-me') {
  console.warn('WARNING: JWT_SECRET is not set. Set it in your Render environment.');
}
