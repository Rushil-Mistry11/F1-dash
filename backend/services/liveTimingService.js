import * as signalR from '@microsoft/signalr';
import { EventEmitter } from 'events';
import fallbackDrivers from '../fallbackDrivers.json' with { type: 'json' };

class LiveTimingService extends EventEmitter {
  constructor() {
    super();
    this.connection = null;
    this.isConnected = false;
    this.HUB_URL = process.env.F1_SIGNALR_HUB_URL || 'https://livetiming.formula1.com/signalrcore';
    this.simulationInterval = null;
    this.cachedDriverList = fallbackDrivers;
  }

  async start() {
    if (process.env.F1_SIMULATION_MODE === 'true') {
      console.log('🧪 F1 Live Timing is running in SIMULATION MODE');
      this.startSimulation();
      return;
    }

    if (this.connection) return;

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl(this.HUB_URL, {
        skipNegotiation: true,
        transport: signalR.HttpTransportType.WebSockets
      })
      .withAutomaticReconnect()
      .build();

    this.connection.on('feed', (dataType, dataPayload) => {
      if (dataType === 'TimingData' && dataPayload && dataPayload.Lines) {
        this.emit('f1-telemetry', dataPayload.Lines);
      }
      if (dataType === 'DriverList' && dataPayload) {
        this.cachedDriverList = dataPayload;
        this.emit('f1-drivers', dataPayload);
      }
    });

    try {
      await this.connection.start();
      this.isConnected = true;
      console.log('Successfully connected to MS SignalR Live Timing');

      await this.connection.invoke('Subscribe', ['TimingData', 'SessionData', 'DriverList']);
      console.log('🎯 Successfully subscribed to F1 Topics: TimingData, SessionData, DriverList');
    } catch (err) {
      console.log('⚠️ MS SignalR connection unavailable: ', err);
      this.isConnected = false;
    }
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

      this.emit('f1-telemetry', simulatedData);
    }, 3000);
  }
}

export const liveTimingService = new LiveTimingService();
