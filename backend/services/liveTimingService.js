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

// NOTE: "FINISHED" is intentionally NOT here. In qualifying the feed reports
// "Finished" at the end of every Q part (Q1, Q2), and the session continues.
// Only "Finalised" / "Ends" mean the whole session is over.
const ENDED_SESSION_STATUSES = new Set([
  'ENDS',
  'FINAL',
  'FINALISED',
  'FINALIZED',
  'COMPLETE',
  'COMPLETED'
]);

// If no live packet arrives for this long we fall back to the scheduled window.
const FEED_STALE_MS = 10 * 60 * 1000;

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
    this.lastLiveReason = '';
    this.logStream = fs.createWriteStream(logFilePath, { flags: 'a' });

    // Coalesce bursts while keeping timing data responsive. The latest cached
    // state is emitted at most once per topic interval.
    this.pendingBroadcasts = new Map();
    this.broadcastTimers = new Map();
    this.lastBroadcastAt = new Map();

    this.statusCheckInterval = setInterval(() => {
      const currentLive = this.isSessionActuallyLive();
      if (currentLive !== this.lastKnownLiveState) {
        this.lastKnownLiveState = currentLive;
        console.log(`🔄 Live state -> ${currentLive} (${this.lastLiveReason})`);
        this.emit('f1-live-status', this.getLiveStatusPayload());
      }
    }, 15000);
  }


  emitThrottled(topic, payload, intervalMs) {
    this.pendingBroadcasts.set(topic, payload);

    if (this.broadcastTimers.has(topic)) return;

    const now = Date.now();
    const lastSent = this.lastBroadcastAt.get(topic) || 0;
    const waitMs = Math.max(0, intervalMs - (now - lastSent));

    const flush = () => {
      this.broadcastTimers.delete(topic);
      const latestPayload = this.pendingBroadcasts.get(topic);
      this.pendingBroadcasts.delete(topic);
      if (latestPayload !== undefined) {
        this.lastBroadcastAt.set(topic, Date.now());
        this.emit(topic, latestPayload);
      }
    };

    if (waitMs === 0) {
      flush();
    } else {
      const timer = setTimeout(flush, waitMs);
      this.broadcastTimers.set(topic, timer);
    }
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

  /** Latest status string from a payload that has a StatusSeries (or a direct status). */
  getLatestStatusString(payload) {
    if (!payload || typeof payload !== 'object') return '';

    if (payload.StatusSeries && typeof payload.StatusSeries === 'object') {
      const entries = Object.values(payload.StatusSeries).filter(Boolean);
      const latest = entries.reduce((acc, item) => {
        if (!acc) return item;
        return new Date(item.Utc || 0) > new Date(acc.Utc || 0) ? item : acc;
      }, null);
      const s = latest?.SessionStatus || latest?.Status;
      if (typeof s === 'string') return s.trim().toUpperCase();
    }

    const direct = payload.SessionStatus || payload.Status;
    return typeof direct === 'string' ? direct.trim().toUpperCase() : '';
  }

  hasSessionEndedFlag(payload) {
    return ENDED_SESSION_STATUSES.has(this.getLatestStatusString(payload));
  }

  /**
   * Live if:
   *  - the session has not been finalised, AND
   *  - either live packets arrived recently, or we're inside the scheduled window.
   */
  isSessionActuallyLive() {
    if (this.sessionMarkedEnded) {
      this.lastLiveReason = 'session finalised/ended';
      return false;
    }

    const nowMs = Date.now();

    if (this.lastFeedTimestamp > 0 && (nowMs - this.lastFeedTimestamp) < FEED_STALE_MS) {
      this.lastLiveReason = 'recent feed packets';
      return true;
    }

    const info = this.cachedMeetingInfo;
    if (!info || !info.StartDate || !info.EndDate) {
      this.lastLiveReason = 'no recent packets and no StartDate/EndDate';
      return false;
    }

    const rawOffset = String(info.GmtOffset || 'Z').trim();
    const cleanOffset = rawOffset.replace(/^([+-]\d{2}:\d{2}):\d{2}$/, '$1');

    const parseF1Date = (dateStr) => {
      if (!dateStr) return NaN;
      const hasTz = /[Z+-]\d{2}:?\d{2}$|Z$/.test(dateStr);
      return new Date(hasTz ? dateStr : `${dateStr}${cleanOffset}`).getTime();
    };

    const startMs = parseF1Date(info.StartDate);
    const endMs = parseF1Date(info.EndDate);

    if (isNaN(startMs) || isNaN(endMs)) {
      this.lastLiveReason = 'could not parse StartDate/EndDate';
      return false;
    }

    const PRE_BUFFER_MS = 20 * 60 * 1000;
    const POST_BUFFER_MS = 45 * 60 * 1000;

    const inWindow = nowMs >= (startMs - PRE_BUFFER_MS) && nowMs <= (endMs + POST_BUFFER_MS);
    this.lastLiveReason = inWindow ? 'inside scheduled window' : 'outside scheduled window';
    return inWindow;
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
      if (broadcast) {
        this.emitThrottled('f1-sessioninfo', this.cachedMeetingInfo, 2000);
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
        this.emitThrottled('f1-telemetry', this.cachedTelemetryData, 200);
      }
    }

    if (dataType === 'TimingStats' && dataPayload.Lines) {
      Object.keys(dataPayload.Lines).forEach((driverNum) => {
        const strNum = String(driverNum);
        if (!this.cachedStatsData[strNum]) this.cachedStatsData[strNum] = {};
        mergeDeep(this.cachedStatsData[strNum], dataPayload.Lines[driverNum]);
      });
      if (broadcast && this.isSessionActuallyLive()) {
        this.emitThrottled('f1-stats', this.cachedStatsData, 200);
      }
    }

    if (dataType === 'TimingAppData' && dataPayload.Lines) {
      Object.keys(dataPayload.Lines).forEach((driverNum) => {
        this.mergeTyreEntry(String(driverNum), dataPayload.Lines[driverNum]);
      });
      if (broadcast && this.isSessionActuallyLive()) {
        this.emitThrottled('f1-tyres', this.cachedTyreData, 1000);
      }
    }

    if (dataType === 'TyreStintSeries' && dataPayload.Stints) {
      Object.keys(dataPayload.Stints).forEach((driverNum) => {
        this.mergeTyreEntry(String(driverNum), { Stints: dataPayload.Stints[driverNum] });
      });
      if (broadcast && this.isSessionActuallyLive()) {
        this.emitThrottled('f1-tyres', this.cachedTyreData, 1000);
      }
    }

    if (dataType === 'DriverList') {
      const incoming = dataPayload.Drivers || dataPayload;
      if (typeof incoming === 'object') {
        Object.keys(incoming).forEach((num) => {
          this.mergeDriverEntry(String(num), incoming[num]);
        });
        if (broadcast && this.isSessionActuallyLive()) {
          this.emitThrottled('f1-drivers', this.cachedDriverList, 1000);
        }
      }
    }

    if (dataType === 'SessionData') {
      mergeDeep(this.cachedSessionInfo, dataPayload);

      // Non-latching: recomputed from the LATEST status in the merged series,
      // so a new "Started" clears an earlier "Finished"/"Ends".
      this.sessionMarkedEnded = this.hasSessionEndedFlag(this.cachedSessionInfo);

      if (broadcast) {
        if (this.isSessionActuallyLive()) {
          this.emitThrottled('f1-session', this.cachedSessionInfo, 1000);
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
        this.emitThrottled('f1-weather', this.cachedWeather, 5000);
      }
    }

    if (dataType === 'LapCount') {
      this.cachedLapCount = { ...this.cachedLapCount, ...dataPayload };
      if (broadcast && this.isSessionActuallyLive()) {
        this.emitThrottled('f1-lapcount', this.cachedLapCount, 1000);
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

      if (!wasLive && nowLive) {
        console.log(`🟢 Went live (${this.lastLiveReason})`);
        this.emit('f1-live-status', this.getLiveStatusPayload());
        this.broadcastFullCache();
      } else if (wasLive && !nowLive) {
        console.log(`🔴 Went not-live (${this.lastLiveReason})`);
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

        console.log(
          `ℹ️ Snapshot: live=${liveStatus.isLive} (${this.lastLiveReason}) | ` +
          `${liveStatus.meetingName} - ${liveStatus.sessionName} | ` +
          `start=${liveStatus.startDate} end=${liveStatus.endDate} | ` +
          `latestStatus=${this.getLatestStatusString(this.cachedSessionInfo) || 'n/a'}`
        );

        if (liveStatus.isLive) {
          this.broadcastFullCache();
        }
      }
    } catch (err) {
      console.error('❌ SignalR connection error:', err.message);
      setTimeout(() => this.start(), 5000);
    }
  }
}

export const liveTimingService = new LiveTimingService();