import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { apiRouter } from './routes/api.js';
import { liveTimingService } from './services/liveTimingService.js';

const app = express();
const PORT = process.env.PORT || 5000;

const FRONTEND_URL = process.env.FRONTEND_URL || '*';
app.use(cors({ origin: FRONTEND_URL }));
app.use(express.json());
app.use('/api', apiRouter);

const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Initialize Live Timing Service
liveTimingService.start().catch(err => console.error('LiveTimingService start error:', err));

// Bridge all SignalR events to Socket.io
const LIVE_TOPICS = [
  'f1-telemetry',
  'f1-drivers',
  'f1-tyres',
  'f1-stats',
  'f1-session',
  'f1-sessioninfo',
  'f1-weather',
  'f1-lapcount',
  'f1-live-status'
];

LIVE_TOPICS.forEach((topic) => {
  liveTimingService.on(topic, (data) => {
    io.emit(topic, data);
  });
});

// Periodically verify session window every 30s (e.g., when a session starts or ends)
setInterval(() => {
  io.emit('f1-live-status', liveTimingService.getLiveStatusPayload());
}, 30000);

// Helper to hydrate a newly connected client ONLY if a session is genuinely live
function hydrateSocket(socket) {
  const status = liveTimingService.getLiveStatusPayload();
  socket.emit('f1-live-status', status);

  if (!status.isLive) {
    return;
  }

  if (Object.keys(liveTimingService.cachedDriverList).length > 0) {
    socket.emit('f1-drivers', liveTimingService.cachedDriverList);
  }
  if (Object.keys(liveTimingService.cachedTyreData).length > 0) {
    socket.emit('f1-tyres', liveTimingService.cachedTyreData);
  }
  if (Object.keys(liveTimingService.cachedSessionInfo).length > 0) {
    socket.emit('f1-session', liveTimingService.cachedSessionInfo);
  }
  if (Object.keys(liveTimingService.cachedTelemetryData).length > 0) {
    socket.emit('f1-telemetry', liveTimingService.cachedTelemetryData);
  }
  if (Object.keys(liveTimingService.cachedStatsData).length > 0) {
    socket.emit('f1-stats', liveTimingService.cachedStatsData);
  }
  if (Object.keys(liveTimingService.cachedMeetingInfo).length > 0) {
    socket.emit('f1-sessioninfo', liveTimingService.cachedMeetingInfo);
  }
  if (Object.keys(liveTimingService.cachedWeather).length > 0) {
    socket.emit('f1-weather', liveTimingService.cachedWeather);
  }
  if (Object.keys(liveTimingService.cachedLapCount).length > 0) {
    socket.emit('f1-lapcount', liveTimingService.cachedLapCount);
  }
}

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  hydrateSocket(socket);

  socket.on('request-live-snapshot', () => {
    hydrateSocket(socket);
  });

  socket.on('joinSession', ({ roundId, type }) => {
    const room = `room:${roundId}_${type}`;
    socket.join(room);
  });

  socket.on('leaveSession', () => {
    console.log('Client leaving session:', socket.id);
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

server.listen(PORT, () => console.log(`🚀 F1 Engine running on port ${PORT}`));