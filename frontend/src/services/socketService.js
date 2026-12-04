import { io } from 'socket.io-client';
import { API_URL } from '../config';

const SOCKET_SERVER_URL = API_URL;

class SocketService {
  constructor() {
    this.socket = null;
  }

  connect() {
    if (this.socket) return this.socket;

    this.socket = io(SOCKET_SERVER_URL, {
      transports: ['websocket'],
    });

    this.socket.on('connect', () => {
      console.log('Connected to F1 Socket Server');
    });

    this.socket.on('disconnect', () => {
      console.log('Disconnected from F1 Socket Server');
    });

    return this.socket;
  }

  joinSession(roundId, type) {
    const socket = this.connect();
    socket.emit('joinSession', { roundId, type });
  }

  leaveSession() {
    if (this.socket) {
      this.socket.emit('leaveSession');
    }
  }

  onTimingUpdate(callback) {
    const socket = this.connect();
    socket.on('timingUpdate', callback);

    return () => {
      socket.off('timingUpdate', callback);
    };
  }

  onF1Telemetry(callback) {
    const socket = this.connect();
    socket.on('f1-telemetry', callback);

    return () => {
      socket.off('f1-telemetry', callback);
    };
  }

  onF1Drivers(callback) {
    const socket = this.connect();
    socket.on('f1-drivers', callback);

    return () => {
      socket.off('f1-drivers', callback);
    };
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}

export const socketService = new SocketService();
