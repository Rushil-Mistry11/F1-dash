import * as signalR from '@microsoft/signalr';
import { EventEmitter } from 'events';

class LiveTimingService extends EventEmitter {
  constructor() {
    super();
    this.connection = null;
    this.isConnected = false;
    // Load from environment variable or use the official F1 Live Timing endpoint
    this.HUB_URL = process.env.F1_SIGNALR_HUB_URL || 'https://livetiming.formula1.com/signalrcore';
    this.simulationInterval = null;
  }

  async start() {
    // If simulation mode is enabled, we don't need to connect to the real server
    if (process.env.F1_SIMULATION_MODE === 'true') {
      console.log('🧪 F1 Live Timing is running in SIMULATION MODE');
      this.startSimulation();
      return;
    }

    if (this.connection) return;

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl(this.HUB_URL)
      .withAutomaticReconnect()
      .build();

    this.connection.on('TimingUpdate', (data) => {
      const normalized = this.normalizeTimingData(data);
      this.emit('timingUpdate', normalized);
    });

    this.connection.on('PositionUpdate', (data) => {
      const normalized = this.normalizePositionData(data);
      this.emit('positionUpdate', normalized);
    });

    try {
      await this.connection.start();
      this.isConnected = true;
      console.log('Successfully connected to MS SignalR Live Timing');
    } catch (err) {
      // Silently log the error instead of letting it bubble as a crash
      console.log('⚠️ MS SignalR connection unavailable (This is normal when no session is live).');
      this.isConnected = false;
    }
  }

  startSimulation() {
    const mockDrivers = [
      { driverNumber: 1, driverName: 'Max Verstappen', teamName: 'Red Bull Racing' },
      { driverNumber: 63, driverName: 'George Russell', teamName: 'Mercedes' },
      { driverNumber: 55, driverName: 'Carlos Sainz', teamName: 'Ferrari' },
      { driverNumber: 4, driverName: 'Lando Norris', teamName: 'McLaren' },
      { driverNumber: 16, driverName: 'Charles Leclerc', teamName: 'Ferrari' },
    ];

    this.simulationInterval = setInterval(() => {
      const simulatedData = mockDrivers.map((d, i) => ({
        position: i + 1,
        driverNumber: d.driverNumber,
        driverName: d.driverName,
        teamName: d.teamName,
        laps: Math.floor(Math.random() * 50) + 1,
        currentTime: `${Math.floor(Math.random() * 1)}:${Math.floor(Math.random() * 60)}.${Math.floor(Math.random() * 999)}`,
        status: 'Racing',
        points: (Math.random() * 25).toFixed(1)
      }));

      this.emit('timingUpdate', this.normalizeTimingData(simulatedData));
    }, 3000); // Update every 3 seconds
  }

  async stop() {
    if (this.simulationInterval) {
      clearInterval(this.simulationInterval);
    }
    if (this.connection) {
      await this.connection.stop();
      this.connection = null;
      this.isConnected = false;
    }
  }

  normalizeTimingData(raw) {
    return raw.map(entry => ({
      position: entry.position,
      driver_number: entry.driverNumber,
      driver_name: entry.driverName,
      team_name: entry.teamName,
      number_of_laps: entry.laps,
      total_time: entry.currentTime,
      status: entry.status || 'Racing',
      points: entry.points || '0'
    }));
  }

  normalizePositionData(raw) {
    return raw.map(entry => ({
      position: entry.position,
      driver_number: entry.driverNumber,
      driver_name: entry.driverName,
      team_name: entry.teamName,
    }));
  }
}

export const liveTimingService = new LiveTimingService();
