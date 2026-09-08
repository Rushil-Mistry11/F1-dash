import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, Timer, Flag, Activity, AlertCircle } from 'lucide-react';
import { apiService } from '../services/apiService';
import SessionAnalysisView from './SessionAnalyticsView';

/**
 * F1WeekendDashboard
 * -----------------------------------------------------------------------
 * Thin shell: owns the meeting/session picker only. All result rendering
 * (leaderboard, lap breakdown, tyre stints) is delegated to
 * <SessionAnalysisView />, which lazy-loads each tab's data on demand.
 *
 * This used to also own PracticeTable/QualifyingTable/RaceTable and an
 * eager fetch effect that pulled drivers + laps + positions + stints +
 * session_result in one Promise.all on every session switch — 5
 * simultaneous OpenF1 calls per click, which is the exact 429 risk
 * SessionAnalysisView's per-tab lazy loading was built to avoid. Removed
 * in favor of delegating to it directly.
 * -----------------------------------------------------------------------
 */

const LoadingSkeleton = () => (
  <div className="w-full animate-pulse space-y-4 p-6">
    <div className="h-12 bg-slate-800 rounded-md w-full" />
    <div className="space-y-2">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="h-10 bg-slate-900 rounded-md w-full" />
      ))}
    </div>
  </div>
);

export default function F1WeekendDashboard({
  activeMeetingKey,
  setActiveMeetingKey,
  activeSessionKey,
  setActiveSessionKey,
}) {
  const [isLoading, setIsLoading] = useState(false);
  const [meetings, setMeetings] = useState([]);
  const [sessions, setSessions] = useState([]);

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

      <main className="max-w-7xl mx-auto space-y-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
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
          <div className="px-2 py-1 bg-slate-950 rounded text-[10px] font-mono text-slate-400 border border-slate-700">
            SESSION_ID: {activeSessionKey ?? '—'}
          </div>
        </div>

        {isLoading ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <LoadingSkeleton />
          </div>
        ) : activeSession ? (
          <SessionAnalysisView sessionKey={activeSessionKey} />
        ) : (
          <div className="bg-slate-900 border border-slate-800 rounded-xl flex flex-col items-center justify-center py-20 text-slate-600">
            <AlertCircle size={48} className="mb-4 opacity-20" />
            <p className="font-medium">Select a session to view timing results</p>
          </div>
        )}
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