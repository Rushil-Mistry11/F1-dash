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

// Bridge SignalR events to Socket.io rooms
liveTimingService.on('timingUpdate', (data) => {
  // In a real scenario, we'd determine the current active round/type
  // For now, broadcast to all sessions since we're in a demo/test environment
  // Ideally: io.to(`room:${currentRound}_${currentType}`).emit('timingUpdate', data);
  io.emit('timingUpdate', data);
});

liveTimingService.on('positionUpdate', (data) => {
  io.emit('positionUpdate', data);
});

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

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
