import { io } from 'socket.io-client';

const SOCKET_SERVER_URL =
  import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

class SocketService {
  constructor() {
    this.socket = null;
  }

  // One shared connection is used by App and LiveTimingTab.
  connect() {
    if (this.socket) return this.socket;

    this.socket = io(SOCKET_SERVER_URL, {
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000
    });

    this.socket.on('connect', () => {
      console.log('Connected to F1 Socket Server');
    });

    this.socket.on('disconnect', () => {
      console.log('Disconnected from F1 Socket Server');
    });

    return this.socket;
  }

  joinLiveView() {
    const socket = this.connect();
    const join = () => {
      socket.emit('join-live-viewers');
    };

    if (socket.connected) join();
    socket.on('connect', join);

    return () => {
      socket.off('connect', join);
      if (socket.connected) socket.emit('leave-live-viewers');
    };
  }

  // Retained for compatibility with existing components.
  joinSession(roundId, type) {
    const socket = this.connect();
    socket.emit('joinSession', { roundId, type });
  }

  leaveSession() {
    if (this.socket?.connected) {
      this.socket.emit('leaveSession');
    }
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}

export const socketService = new SocketService();
