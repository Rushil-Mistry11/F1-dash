import React, { useState, useEffect } from 'react';
import { apiService } from '../services/apiService';
import { ChevronRight, ChevronLeft, Calendar as CalendarIcon } from 'lucide-react';

export default function CalendarView({ onRaceClick, navigateToSession }) {
  const [meetingsMap, setMeetingsMap] = useState({});
  const [groupedSessions, setGroupedSessions] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // View State: 'meetings' or 'sessions'
  const [view, setView] = useState('meetings');
  const [selectedMeetingKey, setSelectedMeetingKey] = useState(null);

  useEffect(() => {
    async function loadCalendar() {
      try {
        setLoading(true);

        // Fetch sessions for the year and meeting list in parallel
        const [sessions, meetings] = await Promise.all([
          apiService.getSessions(2026),
          apiService.getMeetings(2026)
        ]);

        // 1. Create a map for meeting names: { meeting_key: "Meeting Name" }
        const names = {};
        meetings.forEach(m => {
          names[m.meeting_key] = m.meeting_name;
        });
        setMeetingsMap(names);

        // 2. Group sessions by meeting_key: { meeting_key: [session1, session2, ...] }
        const grouped = sessions.reduce((acc, session) => {
          const key = session.meeting_key;
          if (!acc[key]) acc[key] = [];
          acc[key].push(session);
          return acc;
        }, {});
        setGroupedSessions(grouped);

      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    loadCalendar();
  }, []);

  // OpenF1 returns the session timestamp as `date_start` (not `utc_datetime`).
  // Guard against missing/invalid values so we render "TBD" instead of the
  // literal string "Invalid Date".
  const formatToIST = (utcString) => {
    if (!utcString) return 'TBD';

    const parsedDate = new Date(utcString);
    if (isNaN(parsedDate.getTime())) return 'TBD';

    return parsedDate.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  if (loading) return <div className="text-center py-10 text-slate-500">Loading 2026 Calendar...</div>;
  if (error) return <div className="text-center py-10 text-red-400">Error: {error}</div>;

  // View: Meetings List
  if (view === 'meetings') {
    const meetingKeys = Object.keys(groupedSessions).sort((a, b) => a - b);

    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2 text-slate-400 mb-4">
          <CalendarIcon size={18} />
          <h2 className="text-sm font-bold uppercase tracking-widest">Season Schedule 2026</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {meetingKeys.length > 0 ? (
            meetingKeys.map((key) => {
              const sessions = groupedSessions[key];
              const name = meetingsMap[key] || `Meeting ${key}`;
              const firstSessionDate = sessions[0]?.date_start;

              return (
                <div
                  key={key}
                  onClick={() => {
                    setSelectedMeetingKey(key);
                    setView('sessions');
                  }}
                  className="bg-[#11151f] rounded-xl border border-slate-900 p-4 hover:border-red-500/50 transition-all cursor-pointer group"
                >
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-100 group-hover:text-red-400 transition-colors">
                        {name}
                      </h3>
                      <p className="text-xs text-slate-500">{sessions.length} Official Sessions</p>
                    </div>
                    <ChevronRight size={16} className="text-slate-600 group-hover:text-red-500 transition-colors" />
                  </div>
                  <div className="flex justify-between items-center mt-4">
                    <div className="text-[11px] font-mono text-slate-400">
                      🇮🇳 {formatToIST(firstSessionDate)}
                    </div>
                    <span className="text-[9px] font-mono bg-red-950/40 border border-red-900/40 text-red-400 px-2 py-1 rounded">
                      VIEW SESSIONS ➔
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="col-span-full text-center py-10 text-slate-600 text-xs font-mono">
              No race data available for 2026.
            </div>
          )}
        </div>
      </div>
    );
  }

  // View: Sessions for Selected Meeting
  const sessions = groupedSessions[selectedMeetingKey] || [];
  const meetingName = meetingsMap[selectedMeetingKey] || `Meeting ${selectedMeetingKey}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={() => setView('meetings')}
          className="p-2 hover:bg-slate-800 rounded-full text-slate-400 hover:text-white transition-colors"
        >
          <ChevronLeft size={20} />
        </button>
        <div>
          <h2 className="text-xl font-black uppercase italic tracking-tighter text-white">
            {meetingName}
          </h2>
          <p className="text-xs text-slate-500 uppercase tracking-widest">Select a session to view timing</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3">
        {sessions.length > 0 ? (
          sessions.map((session) => (
            <div
              key={session.session_key}
              onClick={() => navigateToSession(selectedMeetingKey, session.session_key)}
              className="bg-[#11151f] p-4 rounded-xl border border-slate-900 flex items-center justify-between hover:border-red-500/50 transition-all cursor-pointer group"
            >
              <div className="flex items-center gap-4">
                <div className="w-1 h-10 bg-red-600 rounded-full" />
                <div>
                  <h4 className="text-sm font-bold text-slate-100 group-hover:text-red-400 transition-colors">
                    {session.session_name}
                  </h4>
                  <p className="text-xs text-slate-500 font-mono">
                    {formatToIST(session.date_start)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-mono text-slate-600 group-hover:text-slate-400">
                  ID: {session.session_key}
                </span>
                <ChevronRight size={16} className="text-slate-600 group-hover:text-red-500 transition-colors" />
              </div>
            </div>
          ))
        ) : (
          <div className="text-center py-10 text-slate-600 text-sm">
            No sessions found for this meeting.
          </div>
        )}
      </div>
    </div>
  );
}