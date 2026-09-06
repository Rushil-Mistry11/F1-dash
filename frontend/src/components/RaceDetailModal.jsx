import React, { useState } from 'react';
import SessionAnalyticsView from './SessionAnalyticsView';

export default function RaceDetailModal({ race, onClose, onSessionSelect }) {
  const [selectedSession, setSelectedSession] = useState(null);

  // Define the standard weekend structure
  const standardSessions = [
    { name: 'Practice 1', type: 'Practice', order: 1 },
    { name: 'Practice 2', type: 'Practice', order: 2 },
    { name: 'Practice 3', type: 'Practice', order: 3 },
    { name: 'Qualifying', type: 'Qualifying', order: 4 },
    { name: 'Race', type: 'Race', order: 5 },
  ];

  // Merge standard sessions with any data provided by the API
  const sessions = standardSessions.map(std => {
    // Find a matching session in the API data
    const apiSession = race.sessions?.find(s =>
      s.type.toLowerCase() === std.type.toLowerCase()
    );

    return {
      ...std,
      ...apiSession,
      id: apiSession?.name || std.name
    };
  });

  const handleSessionClick = (session) => {
    setSelectedSession(session);
    onSessionSelect(session, race.round);
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="bg-[#11151f] rounded-xl border border-slate-800 max-w-6xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">

        <div className="p-4 bg-[#151b26] border-b border-slate-800 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-black text-slate-100 uppercase tracking-wide">{race.raceName} - Round {race.round}</h2>
          </div>
          <button onClick={onClose} className="bg-slate-800 text-slate-400 w-7 h-7 rounded-full flex items-center justify-center text-xs hover:text-white">✕</button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Session Navigation Sidebar */}
          <div className="w-64 bg-slate-950/50 border-r border-slate-800 p-4 space-y-2">
            <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-4">Weekend Sessions</h3>
            {sessions.map((s, idx) => (
              <button
                key={idx}
                onClick={() => handleSessionClick(s)}
                className={`w-full text-left px-4 py-3 rounded-lg text-xs font-bold transition-all ${selectedSession?.name === s.name ? 'bg-red-600 text-white shadow-lg' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'}`}
              >
                {s.name}
              </button>
            ))}
          </div>

          {/* Analytics View Area */}
          <div className="flex-1 p-6 overflow-y-auto bg-[#0d1117]">
            {selectedSession ? (
              <SessionAnalyticsView session={selectedSession} roundId={race.round} />
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center py-20">
                <div className="text-4xl mb-4">⏱️</div>
                <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wide">Select a session to analyze</h3>
                <p className="text-xs text-slate-500 mt-2 max-w-xs">Choose a session from the sidebar to load telemetry, tyre strategy, and lap times.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
