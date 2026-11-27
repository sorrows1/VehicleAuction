import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { Server } from 'socket.io';
import { auctions } from './auctions.ts';
import { auth } from './auth.ts';
import { config } from './config.ts';
import { databaseTime, db, setupDatabase } from './db.ts';
import { handleError, HttpError } from './http.ts';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { serveClient: false });
const publicFiles = fileURLToPath(new URL('../dist', import.meta.url));
const index = fileURLToPath(new URL('../dist/index.html', import.meta.url));

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
  });
  next();
});
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const origin = req.get('origin');
  if (origin && origin !== config.APP_ORIGIN && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    throw new HttpError(403, 'Request origin is not allowed.');
  }
  next();
}, express.json({ limit: '16kb' }), cookieParser());
app.get('/api/health', async (_req, res) => {
  res.json({ status: 'ok', serverTime: (await databaseTime()).toISOString() });
});
app.use('/api/auth', auth);
app.use('/api', auctions((id) => io.emit('auction:changed', id)));
app.use('/api', (_req, _res) => { throw new HttpError(404, 'API route not found.'); });

if (existsSync(index)) {
  app.use(express.static(publicFiles));
  app.get(/.*/, (req, res, next) => {
    if (req.get('accept')?.includes('text/html')) {
      res.sendFile(index);
      return;
    }
    next();
  });
}
app.use(handleError);

await setupDatabase();
httpServer.listen(config.PORT, '127.0.0.1', () => {
  console.log(`VehicleAuction API listening on http://localhost:${config.PORT}`);
});

function stop() {
  io.close(() => void db.close());
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
