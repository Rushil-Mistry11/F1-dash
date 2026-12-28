import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Timer,
  Flag,
  Activity,
  AlertCircle
} from 'lucide-react';

import { apiService } from '../services/apiService';
import SessionAnalysisView from './SessionAnalyticsView';

const LoadingSkeleton = () => (
  <div className="w-full animate-pulse space-y-4 p-6">
    <div className="h-12 bg-slate-800 rounded-md w-full" />

    <div className="space-y-2">
      {[...Array(6)].map((_, i) => (
        <div
          key={i}
          className="h-10 bg-slate-900 rounded-md w-full"
        />
      ))}
    </div>
  </div>
);

export default function F1WeekendDashboard({
  year = 2026,
  activeMeetingKey,
  setActiveMeetingKey,
  activeSessionKey,
  setActiveSessionKey
}) {
  const [isLoading, setIsLoading] = useState(false);
  const [meetings, setMeetings] = useState([]);
  const [sessions, setSessions] = useState([]);

  // Load meetings whenever the selected season changes.
  useEffect(() => {
    let cancelled = false;

    async function fetchMeetings() {
      setIsLoading(true);
      setMeetings([]);
      setSessions([]);

      try {
        const meetingData = await apiService.getMeetings(year);

        if (cancelled) return;

        setMeetings(meetingData);

        // Keep the current meeting if it exists in the selected season.
        const meetingStillExists = meetingData.some(
          meeting => Number(meeting.meeting_key) === Number(activeMeetingKey)
        );

        if (!meetingStillExists) {
          setActiveMeetingKey(
            meetingData.length > 0
              ? meetingData[0].meeting_key
              : null
          );

          setActiveSessionKey(null);
        }

      } catch (error) {
        console.error('Fetch meetings failed:', error);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchMeetings();

    return () => {
      cancelled = true;
    };
  }, [year]);

  // Load sessions whenever the selected meeting or season changes.
  useEffect(() => {
    let cancelled = false;

    async function fetchSessionList() {
      if (!activeMeetingKey) {
        setSessions([]);
        setActiveSessionKey(null);
        return;
      }

      setIsLoading(true);
      setSessions([]);
      setActiveSessionKey(null);

      try {
        const sessionData = await apiService.getSessions(
          year,
          activeMeetingKey
        );

        if (cancelled) return;

        setSessions(sessionData);

        if (sessionData.length > 0) {
          setActiveSessionKey(sessionData[0].session_key);
        }

      } catch (error) {
        console.error('Fetch sessions failed:', error);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchSessionList();

    return () => {
      cancelled = true;
    };
  }, [year, activeMeetingKey]);

  const activeSession = useMemo(
    () => sessions.find(
      session => Number(session.session_key) === Number(activeSessionKey)
    ),
    [sessions, activeSessionKey]
  );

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

              <p className="text-xs text-slate-500 font-medium uppercase tracking-widest">
                {year} Session Results Hub
              </p>
            </div>

          </div>

          <div className="flex items-center gap-2 bg-slate-900 p-1 rounded-xl border border-slate-800 shadow-inner">

            <Calendar size={16} className="ml-3 text-slate-500" />

            <select
              value={activeMeetingKey || ''}
              onChange={(e) => {
                setActiveMeetingKey(
                  e.target.value ? Number(e.target.value) : null
                );
              }}
              className="bg-transparent text-sm font-bold py-2 px-3 outline-none cursor-pointer hover:text-red-500 transition-colors"
            >

              {meetings.map(meeting => (
                <option
                  key={meeting.meeting_key}
                  value={meeting.meeting_key}
                  className="bg-slate-900"
                >
                  {meeting.meeting_name}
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
                ${
                  Number(activeSessionKey) === Number(session.session_key)
                    ? 'bg-slate-800 text-white border-t-2 border-red-600 shadow-[0_-4px_10px_rgba(225,6,0,0.2)]'
                    : 'bg-slate-900 text-slate-500 hover:bg-slate-800 hover:text-slate-300'
                }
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
              {activeSession?.session_name || 'Select a session'}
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
            <p className="font-medium">
              Select a session to view timing results
            </p>
          </div>
        )}

      </main>

      <footer className="max-w-7xl mx-auto mt-6 flex justify-between items-center text-[10px] text-slate-600 uppercase tracking-widest font-bold">

        <div className="flex items-center gap-4">

          <span className="flex items-center gap-1">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            API Connected
          </span>

          <span className="hidden sm:inline">
            Telemetry Stream Active
          </span>

        </div>

        <div className="hidden sm:block">
          © {year} Motorsport Telemetry Systems
        </div>

      </footer>
    </div>
  );
}