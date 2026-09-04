import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { apiRouter } from './routes/api.js';
import { liveTimingService } from './services/liveTimingService.js';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use('/api', apiRouter);

const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*', // In production, restrict this to your frontend URL
    methods: ['GET', 'POST']
  }
});

// Initialize Live Timing Service
liveTimingService.start().catch(err => console.error('LiveTimingService start error:', err));

// Bridge SignalR events to Socket.io
liveTimingService.on('f1-telemetry', (data) => {
  io.emit('f1-telemetry', data);
});

liveTimingService.on('f1-drivers', (data) => {
  io.emit('f1-drivers', data);
});

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  // Instant hydration safety net: Send over the cached registry immediately
  if (liveTimingService.cachedDriverList) {
    socket.emit('f1-drivers', liveTimingService.cachedDriverList);
  }

  socket.on('joinSession', ({ roundId, type }) => {
    const room = `room:${roundId}_${type}`;
    socket.join(room);
    console.log(`Client ${socket.id} joined room ${room}`);
  });

  socket.on('leaveSession', () => {
    console.log('Client leaving session:', socket.id);
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

server.listen(PORT, () => console.log(`🚀 F1 Engine running on port ${PORT}`));
