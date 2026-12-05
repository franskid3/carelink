import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { authenticate } from './auth.js';
import { errorHandler } from './errors.js';
import { initRealtime } from './realtime.js';
import { initDeviceHub } from './device-hub.js';
import { bootstrap } from './bootstrap.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import patientRoutes from './routes/patients.js';
import encounterRoutes from './routes/encounters.js';
import vitalsRoutes from './routes/vitals.js';
import deviceRoutes from './routes/devices.js';
import clinicalRoutes from './routes/clinical.js';
import billingRoutes from './routes/billing.js';
import portalRoutes from './routes/portal.js';
import notificationRoutes from './routes/notifications.js';
import adminRoutes from './routes/admin.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/auth', authRoutes);
app.use('/api', authenticate);
for (const routes of [userRoutes, patientRoutes, encounterRoutes, vitalsRoutes, deviceRoutes, clinicalRoutes,
  billingRoutes, portalRoutes, notificationRoutes, adminRoutes]) {
  app.use('/api', routes);
}
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built React app (single service on Render)
if (fs.existsSync(config.clientDist)) {
  app.use(express.static(config.clientDist, { index: false, maxAge: '1h', setHeaders: (res, file) => {
    if (file.endsWith('sw.js') || file.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
  } }));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(config.clientDist, 'index.html'));
  });
}
app.use(errorHandler);

const server = http.createServer(app);
initRealtime(server);
initDeviceHub(server);

await bootstrap();
server.listen(config.port, () => console.log(`CareLink running on port ${config.port}`));
