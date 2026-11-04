import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';

const {
  PORT = 10000,
  DASHBOARD_PASSWORD,
  JWT_SECRET,
  DEVICE_TOKEN,
  CORS_ORIGIN = '*'
} = process.env;

if (!DASHBOARD_PASSWORD || !JWT_SECRET || !DEVICE_TOKEN) {
  throw new Error('Set DASHBOARD_PASSWORD, JWT_SECRET and DEVICE_TOKEN in environment variables.');
}
if (JWT_SECRET.length < 32 || DEVICE_TOKEN.length < 24) {
  throw new Error('JWT_SECRET must be 32+ characters and DEVICE_TOKEN must be 24+ characters.');
}

const app = express();
const server = http.createServer(app);
const allowedOrigins = CORS_ORIGIN.split(',').map(x => x.trim()).filter(Boolean);
const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed'));
  }
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '12kb' }));

const io = new Server(server, { cors: corsOptions, transports: ['websocket', 'polling'] });
let latestLocation = null;
const history = [];
const MAX_HISTORY = 5000;

function issueDashboardToken() {
  return jwt.sign({ role: 'viewer' }, JWT_SECRET, { expiresIn: '12h' });
}
function verifyViewer(token) {
  try {
    const data = jwt.verify(token, JWT_SECRET);
    return data.role === 'viewer';
  } catch { return false; }
}
function requireViewer(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!verifyViewer(token)) return res.status(401).json({ error: 'Sign in again to continue.' });
  next();
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'live-gps-tracker' }));

app.post('/api/login', (req, res) => {
  const password = String(req.body?.password || '');
  if (password.length > 256 || password !== DASHBOARD_PASSWORD) {
    return res.status(401).json({ error: 'Incorrect password.' });
  }
  res.json({ token: issueDashboardToken(), expiresIn: 43200 });
});

app.post('/api/location', (req, res) => {
  const token = String(req.headers['x-device-token'] || '');
  if (token !== DEVICE_TOKEN) return res.status(401).json({ error: 'Invalid device token.' });

  const { latitude, longitude, accuracy, speed, heading, battery, timestamp } = req.body || {};
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    return res.status(400).json({ error: 'Valid latitude and longitude are required.' });
  }

  const point = {
    latitude: lat,
    longitude: lon,
    accuracy: Number.isFinite(Number(accuracy)) ? Number(accuracy) : null,
    speed: Number.isFinite(Number(speed)) ? Number(speed) : null,
    heading: Number.isFinite(Number(heading)) ? Number(heading) : null,
    battery: Number.isFinite(Number(battery)) ? Number(battery) : null,
    timestamp: timestamp && Number.isFinite(Date.parse(timestamp)) ? new Date(timestamp).toISOString() : new Date().toISOString()
  };
  latestLocation = point;
  history.push(point);
  if (history.length > MAX_HISTORY) history.shift();
  io.to('viewers').emit('location:update', point);
  res.status(202).json({ ok: true, receivedAt: new Date().toISOString() });
});

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (verifyViewer(token)) return next();
  next(new Error('Unauthorized'));
});
io.on('connection', socket => {
  socket.join('viewers');
  if (latestLocation) socket.emit('location:update', latestLocation);
});

app.get('/api/location/latest', requireViewer, (_req, res) => res.json({ location: latestLocation }));
app.get('/api/location/history', requireViewer, (req, res) => {
  const requested = Math.min(Math.max(Number(req.query.limit) || 500, 1), 2000);
  res.json({ locations: history.slice(-requested) });
});

server.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`GPS tracker API listening on ${PORT}`);
});
