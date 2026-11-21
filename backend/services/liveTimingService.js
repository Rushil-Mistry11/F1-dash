import EventEmitter from 'events';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as signalR from '@microsoft/signalr';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const F1_SIGNALR_URL = 'https://livetiming.formula1.com/signalrcore';
const logFilePath = path.join(__dirname, '../f1_raw_stream.log');
const driversJsonPath = path.join(__dirname, '../drivers.json');

const LIVE_FEED_TYPES = new Set([
  'TimingData',
  'TimingAppData',
  'TyreStintSeries',
  'LapCount',
  'WeatherData',
  'SessionData'
]);

const ENDED_SESSION_STATUSES = new Set([
  'ENDS',
  'FINISHED',
  'FINAL',
  'FINALISED',
  'FINALIZED',
  'COMPLETE',
  'COMPLETED'
]);

let staticDriverInfo = {};
try {
  if (fs.existsSync(driversJsonPath)) {
    staticDriverInfo = JSON.parse(fs.readFileSync(driversJsonPath, 'utf8'));
  }
} catch (e) {
  console.warn('⚠️ Could not load drivers.json fallback:', e.message);
}

function mergeDeep(target, source) {
  if (!source || typeof source !== 'object') return target;
  Object.keys(source).forEach((key) => {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      if (!target[key]) target[key] = {};
      mergeDeep(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  });
  return target;
}

class LiveTimingService extends EventEmitter {
  constructor() {
    super();
    this.resetCaches();
    this.lastFeedTimestamp = 0;
    this.sessionMarkedEnded = false;
    this.lastKnownLiveState = false;
    this.logStream = fs.createWriteStream(logFilePath, { flags: 'a' });

    this.statusCheckInterval = setInterval(() => {
      const currentLive = this.isSessionActuallyLive();
      if (currentLive !== this.lastKnownLiveState) {
        this.lastKnownLiveState = currentLive;
        this.emit('f1-live-status', this.getLiveStatusPayload());
      }
    }, 15000);
  }

  resetCaches() {
    this.cachedDriverList = {};
    this.cachedTyreData = {};
    this.cachedSessionInfo = {};
    this.cachedTelemetryData = {};
    this.cachedStatsData = {};
    this.cachedMeetingInfo = {};
    this.cachedWeather = {};
    this.cachedLapCount = {};
    this.sessionMarkedEnded = false;
  }

  hasSessionEndedFlag(payload) {
    if (!payload || typeof payload !== 'object') return false;

    const directStatus = String(
      payload.SessionStatus || payload.ArchiveStatus || payload.Status || ''
    )
      .trim()
      .toUpperCase();
    if (ENDED_SESSION_STATUSES.has(directStatus)) {
      return true;
    }

    if (payload.StatusSeries && typeof payload.StatusSeries === 'object') {
      const entries = Object.values(payload.StatusSeries).filter(Boolean);
      const latest = entries.reduce((acc, item) => {
        if (!acc) return item;
        return new Date(item.Utc || 0) > new Date(acc.Utc || 0) ? item : acc;
      }, null);
      const seriesStatus = String(latest?.SessionStatus || latest?.Status || '')
        .trim()
        .toUpperCase();
      if (ENDED_SESSION_STATUSES.has(seriesStatus)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Determines if the F1 session is genuinely live right now:
   * 1. Checks if active timing/session feed packets arrived in the last 3 minutes
   *    (unless the session has been explicitly marked ended).
   * 2. Normalizes F1 GmtOffset (e.g., "-08:00:00" -> "-08:00") and compares
   *    current UTC time against StartDate / EndDate (with buffer).
   */
  isSessionActuallyLive() {
    if (this.sessionMarkedEnded) {
      return false;
    }

    const nowMs = Date.now();

    // 1. Primary truth: Active real-time timing/session deltas arriving
    if (this.lastFeedTimestamp > 0 && (nowMs - this.lastFeedTimestamp) < 3 * 60 * 1000) {
      return true;
    }

    // 2. Secondary check: Scheduled StartDate / EndDate window from SessionInfo
    const info = this.cachedMeetingInfo;
    if (!info || !info.StartDate || !info.EndDate) {
      return false;
    }

    const rawOffset = String(info.GmtOffset || 'Z').trim();
    // Strip trailing seconds from "-08:00:00" -> "-08:00" so JS Date parses reliably
    const cleanOffset = rawOffset.replace(/^([+-]\d{2}:\d{2}):\d{2}$/, '$1');

    const parseF1Date = (dateStr) => {
      if (!dateStr) return NaN;
      const hasTz = /[Z+-]\d{2}:?\d{2}$|Z$/.test(dateStr);
      return new Date(hasTz ? dateStr : `${dateStr}${cleanOffset}`).getTime();
    };

    const startMs = parseF1Date(info.StartDate);
    const endMs = parseF1Date(info.EndDate);

    if (isNaN(startMs) || isNaN(endMs)) return false;

    const PRE_BUFFER_MS = 20 * 60 * 1000;
    const POST_BUFFER_MS = 45 * 60 * 1000;

    return nowMs >= (startMs - PRE_BUFFER_MS) && nowMs <= (endMs + POST_BUFFER_MS);
  }

  getLiveStatusPayload() {
    const live = this.isSessionActuallyLive();
    return {
      isLive: live,
      meetingName: this.cachedMeetingInfo?.Meeting?.Name || null,
      sessionName: this.cachedMeetingInfo?.Name || null,
      startDate: this.cachedMeetingInfo?.StartDate || null,
      endDate: this.cachedMeetingInfo?.EndDate || null
    };
  }

  broadcastFullCache() {
    this.emit('f1-drivers', this.cachedDriverList);
    this.emit('f1-tyres', this.cachedTyreData);
    this.emit('f1-telemetry', this.cachedTelemetryData);
    this.emit('f1-stats', this.cachedStatsData);
    if (Object.keys(this.cachedSessionInfo).length > 0) this.emit('f1-session', this.cachedSessionInfo);
    if (Object.keys(this.cachedMeetingInfo).length > 0) this.emit('f1-sessioninfo', this.cachedMeetingInfo);
    if (Object.keys(this.cachedWeather).length > 0) this.emit('f1-weather', this.cachedWeather);
    if (Object.keys(this.cachedLapCount).length > 0) this.emit('f1-lapcount', this.cachedLapCount);
  }

  logRawPayload(topic, payload) {
    const timestamp = new Date().toISOString();
    const logEntry = `\n--- [${timestamp}] TOPIC: ${topic} ---\n` + JSON.stringify(payload, null, 2) + '\n';
    this.logStream.write(logEntry);
  }

  mergeDriverEntry(strNum, incomingFragment) {
    if (!this.cachedDriverList[strNum]) {
      this.cachedDriverList[strNum] = { ...(staticDriverInfo[strNum] || {}) };
    }
    mergeDeep(this.cachedDriverList[strNum], incomingFragment);
  }

  mergeTyreEntry(strNum, incomingFragment) {
    if (!this.cachedTyreData[strNum]) {
      this.cachedTyreData[strNum] = {};
    }
    mergeDeep(this.cachedTyreData[strNum], incomingFragment);
  }

  applyPayload(dataType, dataPayload, { broadcast = true } = {}) {
    if (!dataPayload) return;

    if (dataType === 'SessionInfo') {
      const prevKey = this.cachedMeetingInfo?.Key;
      if (prevKey && dataPayload.Key && prevKey !== dataPayload.Key) {
        this.resetCaches();
      }
      mergeDeep(this.cachedMeetingInfo, dataPayload);
      if (this.hasSessionEndedFlag(this.cachedMeetingInfo) || this.hasSessionEndedFlag(dataPayload)) {
        this.sessionMarkedEnded = true;
      }
      if (broadcast) {
        this.emit('f1-sessioninfo', this.cachedMeetingInfo);
        const statusPayload = this.getLiveStatusPayload();
        this.lastKnownLiveState = statusPayload.isLive;
        this.emit('f1-live-status', statusPayload);
      }
    }

    if (dataType === 'TimingData' && dataPayload.Lines) {
      Object.keys(dataPayload.Lines).forEach((driverNum) => {
        const strNum = String(driverNum);
        if (!this.cachedTelemetryData[strNum]) this.cachedTelemetryData[strNum] = {};
        mergeDeep(this.cachedTelemetryData[strNum], dataPayload.Lines[driverNum]);
      });
      if (broadcast && this.isSessionActuallyLive()) {
        this.emit('f1-telemetry', this.cachedTelemetryData);
      }
    }

    if (dataType === 'TimingStats' && dataPayload.Lines) {
      Object.keys(dataPayload.Lines).forEach((driverNum) => {
        const strNum = String(driverNum);
        if (!this.cachedStatsData[strNum]) this.cachedStatsData[strNum] = {};
        mergeDeep(this.cachedStatsData[strNum], dataPayload.Lines[driverNum]);
      });
      if (broadcast && this.isSessionActuallyLive()) {
        this.emit('f1-stats', this.cachedStatsData);
      }
    }

    if (dataType === 'TimingAppData' && dataPayload.Lines) {
      Object.keys(dataPayload.Lines).forEach((driverNum) => {
        this.mergeTyreEntry(String(driverNum), dataPayload.Lines[driverNum]);
      });
      if (broadcast && this.isSessionActuallyLive()) {
        this.emit('f1-tyres', this.cachedTyreData);
      }
    }

    if (dataType === 'TyreStintSeries' && dataPayload.Stints) {
      Object.keys(dataPayload.Stints).forEach((driverNum) => {
        this.mergeTyreEntry(String(driverNum), { Stints: dataPayload.Stints[driverNum] });
      });
      if (broadcast && this.isSessionActuallyLive()) {
        this.emit('f1-tyres', this.cachedTyreData);
      }
    }

    if (dataType === 'DriverList') {
      const incoming = dataPayload.Drivers || dataPayload;
      if (typeof incoming === 'object') {
        Object.keys(incoming).forEach((num) => {
          this.mergeDriverEntry(String(num), incoming[num]);
        });
        if (broadcast && this.isSessionActuallyLive()) {
          this.emit('f1-drivers', this.cachedDriverList);
        }
      }
    }

    if (dataType === 'SessionData') {
      mergeDeep(this.cachedSessionInfo, dataPayload);
      if (this.hasSessionEndedFlag(dataPayload)) {
        this.sessionMarkedEnded = true;
      }
      if (broadcast) {
        if (this.isSessionActuallyLive()) {
          this.emit('f1-session', this.cachedSessionInfo);
        }
        const statusPayload = this.getLiveStatusPayload();
        if (statusPayload.isLive !== this.lastKnownLiveState) {
          this.lastKnownLiveState = statusPayload.isLive;
          this.emit('f1-live-status', statusPayload);
        }
      }
    }

    if (dataType === 'WeatherData') {
      this.cachedWeather = { ...this.cachedWeather, ...dataPayload };
      if (broadcast && this.isSessionActuallyLive()) {
        this.emit('f1-weather', this.cachedWeather);
      }
    }

    if (dataType === 'LapCount') {
      this.cachedLapCount = { ...this.cachedLapCount, ...dataPayload };
      if (broadcast && this.isSessionActuallyLive()) {
        this.emit('f1-lapcount', this.cachedLapCount);
      }
    }
  }

  async start() {
    console.log('⚡ Connecting to official Formula 1 SignalR Hub...');

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(F1_SIGNALR_URL, {
        transport: signalR.HttpTransportType.WebSockets,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      })
      .withAutomaticReconnect()
      .build();

    connection.on('feed', (dataType, dataPayload) => {
      if (!dataPayload) return;

      const wasLive = this.isSessionActuallyLive();
      if (LIVE_FEED_TYPES.has(dataType) && !this.hasSessionEndedFlag(dataPayload)) {
        this.lastFeedTimestamp = Date.now();
      }

      this.logRawPayload(dataType, dataPayload);
      this.applyPayload(dataType, dataPayload, { broadcast: true });

      const nowLive = this.isSessionActuallyLive();
      this.lastKnownLiveState = nowLive;

      // If this packet just transitioned the session to live, flush full cached snapshot
      if (!wasLive && nowLive) {
        this.emit('f1-live-status', this.getLiveStatusPayload());
        this.broadcastFullCache();
      } else if (wasLive && !nowLive) {
        this.emit('f1-live-status', this.getLiveStatusPayload());
      }
    });

    try {
      await connection.start();
      const initialSnapshot = await connection.invoke('Subscribe', [
        'TimingData',
        'TimingAppData',
        'TyreStintSeries',
        'DriverList',
        'SessionData',
        'SessionInfo',
        'WeatherData',
        'LapCount',
        'TimingStats'
      ]);

      console.log('✅ SignalR Connection Established!');

      if (initialSnapshot && typeof initialSnapshot === 'object') {
        this.logRawPayload('InitialSnapshot', initialSnapshot);
        if (initialSnapshot.SessionInfo) {
          this.applyPayload('SessionInfo', initialSnapshot.SessionInfo, { broadcast: false });
        }
        Object.keys(initialSnapshot).forEach((dataType) => {
          if (dataType !== 'SessionInfo') {
            this.applyPayload(dataType, initialSnapshot[dataType], { broadcast: false });
          }
        });

        const liveStatus = this.getLiveStatusPayload();
        this.lastKnownLiveState = liveStatus.isLive;
        this.emit('f1-live-status', liveStatus);

        if (liveStatus.isLive) {
          console.log(`🟢 Session LIVE: ${liveStatus.meetingName} - ${liveStatus.sessionName}`);
          this.broadcastFullCache();
        } else {
          console.log('ℹ️ SignalR snapshot is from a past session. Suppressing stale data broadcast.');
        }
      }
    } catch (err) {
      console.error('❌ SignalR connection error:', err.message);
      setTimeout(() => this.start(), 5000);
    }
  }
}

export const liveTimingService = new LiveTimingService();