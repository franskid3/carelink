import { Server } from 'socket.io';
import { COOKIE_NAME, userFromToken } from './auth.js';

let io = null;

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function initRealtime(server) {
  // destroyUpgrade:false lets the /device WebSocket share the HTTP server
  io = new Server(server, { path: '/socket.io', destroyUpgrade: false });

  io.use(async (socket, next) => {
    const user = await userFromToken(parseCookies(socket.handshake.headers.cookie)[COOKIE_NAME]);
    if (!user) return next(new Error('unauthorized'));
    socket.data.user = user;
    next();
  });

  io.on('connection', (socket) => {
    const u = socket.data.user;
    socket.join(`user:${u.id}`);
    socket.join(`role:${u.role}`);
    if (u.role === 'PATIENT' && u.patientId) socket.join(`patient:${u.patientId}`);
    socket.on('session:watch', (id) => {
      if (u.role !== 'PATIENT' && typeof id === 'string') socket.join(`session:${id}`);
    });
    socket.on('session:unwatch', (id) => {
      if (typeof id === 'string') socket.leave(`session:${id}`);
    });
  });
}

export function emitTo(rooms, event, payload) {
  if (io) io.to(rooms).emit(event, payload);
}

export const STAFF_ROOMS = ['role:ADMIN', 'role:DOCTOR', 'role:NURSE'];
