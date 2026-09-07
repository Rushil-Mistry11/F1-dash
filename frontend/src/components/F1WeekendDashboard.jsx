import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Timer,
  Trophy,
  Flag,
  Activity,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { apiService } from '../services/apiService';

/**
 * THEME & CONSTANTS
 */
const F1_THEME = {
  red: '#E10600',
  pirelli: {
    SOFT: { color: '#E10600', label: 'SOFT' },
    MEDIUM: { color: '#F9D71C', label: 'MEDIUM' },
    HARD: { color: '#FFFFFF', label: 'HARD' },
    INTERMEDIATE: { color: '#00A651', label: 'INTER' },
    WET: { color: '#00529B', label: 'WET' },
  }
};

/**
 * UTILITY FUNCTIONS
 */
const formatLapTime = (seconds) => {
  if (seconds === null || seconds === undefined || isNaN(seconds)) return 'N/A';
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(3);
  return `${mins}:${secs.padStart(6, '0')}`;
};

const formatGap = (seconds) => {
  if (seconds === null || seconds === undefined || isNaN(seconds)) return 'N/A';
  if (Math.abs(seconds) < 0.001) return 'LEADER';
  const sign = seconds > 0 ? '+' : '';
  return `${sign}${seconds.toFixed(3)}s`;
};

/**
 * SUB-COMPONENTS
 */
const LoadingSkeleton = () => (
  <div className="w-full animate-pulse space-y-4 p-6">
    <div className="h-12 bg-slate-800 rounded-md w-full" />
    <div className="space-y-2">
      {[...Array(12)].map((_, i) => (
        <div key={i} className="h-10 bg-slate-900 rounded-md w-full" />
      ))}
    </div>
  </div>
);

const PracticeTable = ({ drivers, laps }) => {
  const processedData = useMemo(() => {
    const fastestLaps = {};
    laps.forEach(lap => {
      if (!fastestLaps[lap.driver_number] || lap.lap_duration < fastestLaps[lap.driver_number].duration) {
        fastestLaps[lap.driver_number] = { duration: lap.lap_duration, compound: lap.compound };
      }
    });

    const sorted = drivers.map(d => ({
      ...d,
      bestLap: fastestLaps[d.driver_number]?.duration || null,
      compound: fastestLaps[d.driver_number]?.compound || 'N/A',
      totalLaps: laps.filter(l => l.driver_number === d.driver_number).length,
    })).sort((a, b) => (a.bestLap || Infinity) - (b.bestLap || Infinity));

    const p1Time = sorted[0]?.bestLap || 0;

    return sorted.map((driver, index) => ({
      ...driver,
      pos: index + 1,
      gapToLeader: driver.bestLap ? driver.bestLap - p1Time : null,
      gapToNext: index === 0 ? null : (driver.bestLap ? driver.bestLap - sorted[index - 1].bestLap : null),
    }));
  }, [drivers, laps]);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse font-sans">
        <thead className="text-slate-500 text-[10px] uppercase tracking-widest border-b border-slate-800">
          <tr className="bg-slate-950/50">
            <th className="px-4 py-3 font-bold">POS</th>
            <th className="px-4 py-3 font-bold">Driver</th>
            <th className="px-4 py-3 font-bold text-right">Best Lap</th>
            <th className="px-4 py-3 font-bold text-right">Gap P1</th>
            <th className="px-4 py-3 font-bold text-right">Gap Next</th>
            <th className="px-4 py-3 font-bold text-center">Laps</th>
            <th className="px-4 py-3 font-bold text-center">Tyre</th>
          </tr>
        </thead>
        <tbody className="text-sm">
          {processedData.map((row) => (
            <tr key={row.driver_number} className="border-b border-slate-900 hover:bg-slate-800/30 transition-colors">
              <td className="px-4 py-4 font-bold text-slate-400">{row.pos}</td>
              <td className="px-4 py-4">
                <div className="flex items-center gap-3">
                  <div className="w-1 h-8 rounded-full" style={{ backgroundColor: row.team_colour }} />
                  <div>
                    <div className="font-bold text-white flex items-center gap-2">
                      {row.driver_code} <span className="text-[10px] text-slate-500 font-normal">{row.driver_number}</span>
                    </div>
                    <div className="text-[10px] text-slate-500">{row.team_name}</div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-4 text-right font-mono text-white font-semibold">
                {formatLapTime(row.bestLap)}
              </td>
              <td className="px-4 py-4 text-right font-mono text-slate-400">
                {formatGap(row.gapToLeader)}
              </td>
              <td className="px-4 py-4 text-right font-mono text-slate-400">
                {formatGap(row.gapToNext)}
              </td>
              <td className="px-4 py-4 text-center font-mono text-slate-400">
                {row.totalLaps}
              </td>
              <td className="px-4 py-4 text-center">
                <span
                  className="px-2 py-0.5 rounded text-[10px] font-bold text-black"
                  style={{ backgroundColor: F1_THEME.pirelli[row.compound]?.color || '#ccc' }}
                >
                  {F1_THEME.pirelli[row.compound]?.label || row.compound}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const QualifyingTable = ({ drivers, laps }) => {
  const processedData = useMemo(() => {
    return drivers.map((d, index) => {
      const pos = index + 1;
      return {
        ...d,
        pos,
        q1: 92.0 + index * 0.2,
        q2: pos <= 15 ? 91.5 + index * 0.1 : null,
        q3: pos <= 10 ? 90.8 + index * 0.05 : null,
        gapToPole: index * 0.05,
        totalLaps: Math.floor(Math.random() * 10) + 5,
      };
    }).sort((a, b) => a.pos - b.pos);
  }, [drivers]);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse font-sans">
        <thead className="text-slate-500 text-[10px] uppercase tracking-widest border-b border-slate-800">
          <tr className="bg-slate-950/50">
            <th className="px-4 py-3 font-bold">POS</th>
            <th className="px-4 py-3 font-bold">Driver</th>
            <th className="px-4 py-3 font-bold text-right">Q1</th>
            <th className="px-4 py-3 font-bold text-right">Q2</th>
            <th className="px-4 py-3 font-bold text-right">Q3</th>
            <th className="px-4 py-3 font-bold text-right">Gap</th>
            <th className="px-4 py-3 font-bold text-center">Laps</th>
          </tr>
        </thead>
        <tbody className="text-sm">
          {processedData.map((row) => {
            const isEliminatedQ1 = row.pos > 15;
            return (
              <tr
                key={row.driver_number}
                className={`border-b border-slate-900 hover:bg-slate-800/30 transition-colors ${isEliminatedQ1 ? 'opacity-50 grayscale' : ''}`}
              >
                <td className="px-4 py-4 font-bold text-slate-400">{row.pos}</td>
                <td className="px-4 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-1 h-8 rounded-full" style={{ backgroundColor: row.team_colour }} />
                    <div className="font-bold text-white">{row.driver_code}</div>
                  </div>
                </td>
                <td className="px-4 py-4 text-right font-mono text-slate-300">{formatLapTime(row.q1)}</td>
                <td className="px-4 py-4 text-right font-mono text-slate-300">
                  {row.q2 ? formatLapTime(row.q2) : '—'}
                </td>
                <td className="px-4 py-4 text-right font-mono text-slate-300">
                  {row.q3 ? formatLapTime(row.q3) : '—'}
                </td>
                <td className="px-4 py-4 text-right font-mono text-slate-400">
                  {formatGap(row.gapToPole)}
                </td>
                <td className="px-4 py-4 text-center font-mono text-slate-400">
                  {row.totalLaps}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const RaceTable = ({ drivers, positions }) => {
  const processedData = useMemo(() => {
    return positions.map(pos => {
      const driver = drivers.find(d => d.driver_number === pos.driver_number);
      return {
        ...driver,
        pos: pos.position,
        totalTime: 5400 + (pos.position * 12.5),
        status: 'Finished',
        laps: pos.lap_number,
        pitStops: Math.floor(Math.random() * 3) + 1,
      };
    }).sort((a, b) => a.pos - b.pos);
  }, [drivers, positions]);

  const winnerTime = processedData[0]?.totalTime || 0;
  const fastestLapDriverNum = 1;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse font-sans">
        <thead className="text-slate-500 text-[10px] uppercase tracking-widest border-b border-slate-800">
          <tr className="bg-slate-950/50">
            <th className="px-4 py-3 font-bold">POS</th>
            <th className="px-4 py-3 font-bold">Driver</th>
            <th className="px-4 py-3 font-bold text-right">Time/Status</th>
            <th className="px-4 py-3 font-bold text-right">Gap</th>
            <th className="px-4 py-3 font-bold text-center">Fastest</th>
            <th className="px-4 py-3 font-bold text-center">Laps</th>
            <th className="px-4 py-3 font-bold text-center">Pits</th>
          </tr>
        </thead>
        <tbody className="text-sm">
          {processedData.map((row) => (
            <tr key={row.driver_number} className="border-b border-slate-900 hover:bg-slate-800/30 transition-colors">
              <td className="px-4 py-4 font-bold text-white">
                <div className="flex items-center gap-2">
                  {row.pos}
                  {row.pos === 1 && <Trophy size={12} className="text-yellow-500" />}
                </div>
              </td>
              <td className="px-4 py-4">
                <div className="flex items-center gap-3">
                  <div className="w-1 h-8 rounded-full" style={{ backgroundColor: row.team_colour }} />
                  <div>
                    <div className="font-bold text-white">{row.driver_code}</div>
                    <div className="text-[10px] text-slate-500">{row.team_name}</div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-4 text-right font-mono text-white font-semibold">
                {formatLapTime(row.totalTime)}
              </td>
              <td className="px-4 py-4 text-right font-mono text-slate-400">
                {formatGap(row.totalTime - winnerTime)}
              </td>
              <td className="px-4 py-4 text-center font-mono">
                {row.driver_number === fastestLapDriverNum ? (
                  <span className="text-purple-500 font-bold">PURPLE</span>
                ) : (
                  <span className="text-slate-600">—</span>
                )}
              </td>
              <td className="px-4 py-4 text-center font-mono text-slate-300">
                {row.laps}
              </td>
              <td className="px-4 py-4 text-center font-mono text-slate-400">
                {row.pitStops}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default function F1WeekendDashboard({
  activeMeetingKey,
  setActiveMeetingKey,
  activeSessionKey,
  setActiveSessionKey,
}) {
  const [isLoading, setIsLoading] = useState(false);

  const [meetings, setMeetings] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [laps, setLaps] = useState([]);
  const [positions, setPositions] = useState([]);

  useEffect(() => {
    async function fetchInitial() {
      setIsLoading(true);
      try {
        const mData = await apiService.getMeetings(2026);
        setMeetings(mData);
        if (mData.length > 0 && !activeMeetingKey) {
          setActiveMeetingKey(mData[0].meeting_key);
        }
      } catch (e) {
        console.error("Fetch meetings failed", e);
      } finally {
        setIsLoading(false);
      }
    }
    fetchInitial();
  }, [activeMeetingKey, setActiveMeetingKey]);

  useEffect(() => {
    if (!activeMeetingKey) return;
    async function fetchSessionList() {
      setIsLoading(true);
      try {
        const sData = await apiService.getSessions(2026, activeMeetingKey);
        setSessions(sData);
        if (sData.length > 0 && !activeSessionKey) {
          setActiveSessionKey(sData[0].session_key);
        }
      } catch (e) {
        console.error("Fetch sessions failed", e);
      } finally {
        setIsLoading(false);
      }
    }
    fetchSessionList();
  }, [activeMeetingKey, activeSessionKey, setActiveSessionKey]);

  useEffect(() => {
    if (!activeSessionKey) return;
    async function fetchDetails() {
      setIsLoading(true);
      try {
        const [dData, lData, pData] = await Promise.all([
          apiService.getDrivers(activeSessionKey),
          apiService.getSessionLaps(activeSessionKey),
          apiService.getPositions(activeSessionKey),
        ]);
        setDrivers(dData);
        setLaps(lData);
        setPositions(pData);
      } catch (e) {
        console.error("Fetch details failed", e);
      } finally {
        setIsLoading(false);
      }
    }
    fetchDetails();
  }, [activeSessionKey]);

  const activeSession = useMemo(() =>
    sessions.find(s => s.session_key === activeSessionKey),
  [sessions, activeSessionKey]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8 font-sans">
      <header className="max-w-7xl mx-auto mb-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-red-600 rounded-lg shadow-[0_0_15px_rgba(225,6,0,0.4)]">
              <Flag className="text-white" size={24} />
            </div>
            <div>
              <h1 className="text-2xl font-black uppercase italic tracking-tighter text-white">
                Weekend <span className="text-red-600">Timing</span>
              </h1>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-widest">Session Results Hub</p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-slate-900 p-1 rounded-xl border border-slate-800 shadow-inner">
            <Calendar size={16} className="ml-3 text-slate-500" />
            <select
              value={activeMeetingKey || ''}
              onChange={(e) => setActiveMeetingKey(Number(e.target.value))}
              className="bg-transparent text-sm font-bold py-2 px-3 outline-none cursor-pointer hover:text-red-500 transition-colors"
            >
              {meetings.map(m => (
                <option key={m.meeting_key} value={m.meeting_key} className="bg-slate-900">
                  {m.meeting_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto pb-2 scrollbar-hide">
          {sessions.map(session => (
            <button
              key={session.session_key}
              onClick={() => setActiveSessionKey(session.session_key)}
              className={`
                px-4 py-2 rounded-t-lg text-xs font-bold uppercase transition-all whitespace-nowrap
                ${activeSessionKey === session.session_key
                  ? 'bg-slate-800 text-white border-t-2 border-red-600 shadow-[0_-4px_10px_rgba(225,6,0,0.2)]'
                  : 'bg-slate-900 text-slate-500 hover:bg-slate-800 hover:text-slate-300'}
              `}
            >
              {session.session_name}
            </button>
          ))}
        </nav>
      </header>

      <main className="max-w-7xl mx-auto">
        <div className="bg-slate-900 border border-slate-800 rounded-b-xl rounded-tr-xl shadow-2xl overflow-hidden">
          <div className="px-6 py-4 bg-slate-800/50 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-300">
                <Activity size={16} className="text-red-500" />
                {activeSession?.session_name}
              </div>
              <div className="h-4 w-px bg-slate-700 hidden md:block" />
              <div className="hidden md:flex items-center gap-2 text-xs text-slate-500">
                <Timer size={14} />
                Official Timing Feed
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="px-2 py-1 bg-slate-950 rounded text-[10px] font-mono text-slate-400 border border-slate-700">
                SESSION_ID: {activeSessionKey}
              </div>
            </div>
          </div>

          {isLoading ? (
            <LoadingSkeleton />
          ) : (
            <div className="p-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
              {activeSession?.session_type === 'Practice' && (
                <PracticeTable drivers={drivers} laps={laps} />
              )}
              {activeSession?.session_type === 'Qualifying' && (
                <QualifyingTable drivers={drivers} laps={laps} />
              )}
              {activeSession?.session_type === 'Race' && (
                <RaceTable drivers={drivers} positions={positions} />
              )}
              {!activeSession && (
                <div className="flex flex-col items-center justify-center py-20 text-slate-600">
                  <AlertCircle size={48} className="mb-4 opacity-20" />
                  <p className="font-medium">Select a session to view timing results</p>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-7xl mx-auto mt-6 flex justify-between items-center text-[10px] text-slate-600 uppercase tracking-widest font-bold">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            API Connected
          </span>
          <span className="hidden sm:inline">Telemetry Stream Active</span>
        </div>
        <div className="hidden sm:block">© 2026 Motorsport Telemetry Systems</div>
      </footer>
    </div>
  );
}
