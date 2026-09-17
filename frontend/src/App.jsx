import React, { useState, useEffect } from 'react';
import { socketService } from './services/socketService';
import LiveLeaderboard from './components/LiveLeaderboard';
import StandingsView from './components/StandingsView';
import CalendarView from './components/CalendarView';
import RaceDetailModal from './components/RaceDetailModal';
import F1WeekendDashboard from './components/F1WeekendDashboard';
import RostersView from './components/RostersView';

export default function App() {
  const [activeTab, setActiveTab] = useState('standings');
  const [activeRace, setActiveRace] = useState(null);
  const [liveSession, setLiveSession] = useState(null);

  // Session Navigation State
  const [activeMeetingKey, setActiveMeetingKey] = useState(null);
  const [activeSessionKey, setActiveSessionKey] = useState(null);

  const navigateToSession = (meetingKey, sessionKey) => {
    setActiveMeetingKey(meetingKey);
    setActiveSessionKey(sessionKey);
    setActiveTab('weekend');
  };

  useEffect(() => {
    // Poll for live session status using a generic endpoint or socket
    const checkLiveStatus = async () => {
      try {
        const res = await fetch('http://localhost:5000/api/current-live-session');
        const data = await res.json();
        if (data.isLive) {
          setLiveSession({
            round: data.round,
            type: data.type,
            name: data.name
          });
        } else {
          setLiveSession(null);
        }
      } catch (err) {
        console.error('Error polling live session status:', err);
      }
    };

    checkLiveStatus();
    const interval = setInterval(checkLiveStatus, 300000); // Every 5 minutes

    return () => clearInterval(interval);
  }, []);

  // Auto-join socket session when LIVE tab is active and a session is live
  useEffect(() => {
    if (activeTab === 'live' && liveSession) {
      socketService.joinSession(liveSession.round, liveSession.type);
    } else if (activeTab !== 'live') {
      socketService.leaveSession();
    }

    return () => socketService.leaveSession();
  }, [activeTab, liveSession]);

  return (
    <div className="bg-slate-950 text-slate-100 min-h-screen p-6 font-sans">
      <header className="max-w-6xl mx-auto border-b border-slate-900 pb-4 mb-6 flex flex-col sm:flex-row justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-black text-red-500 tracking-wider">🏎️ F1 2026 HUB</h1>
          <p className="text-xs text-slate-400 mt-0.5">Professional Analytics & Season Standings</p>
        </div>
        <div className="bg-slate-900 p-1 rounded-xl border border-slate-800 flex gap-1 overflow-x-auto">
          <button
            onClick={() => setActiveTab('standings')}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${activeTab === 'standings' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            📊 Standings
          </button>
          <button
            onClick={() => setActiveTab('calendar')}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${activeTab === 'calendar' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            🗓️ Calendar
          </button>
          <button
            onClick={() => setActiveTab('weekend')}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${activeTab === 'weekend' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            🏁 Weekend
          </button>
          <button
            onClick={() => setActiveTab('rosters')}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${activeTab === 'rosters' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            👥 Rosters
          </button>
          {liveSession && (
            <button
              onClick={() => setActiveTab('live')}
              className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all relative flex items-center gap-2 whitespace-nowrap ${activeTab === 'live' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'} ${liveSession ? 'animate-pulse border border-red-500/50' : ''}`}
            >
              <span className="w-2 h-2 bg-red-500 rounded-full animate-ping absolute left-2 top-1/2 -translate-y-1/2"></span>
              <span className="ml-2">🔴 Live</span>
            </button>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto">
        {activeTab === 'standings' && <StandingsView />}
        {activeTab === 'calendar' && (
          <CalendarView
            onRaceClick={(race) => setActiveRace(race)}
            navigateToSession={navigateToSession}
          />
        )}
        {activeTab === 'weekend' && (
          <F1WeekendDashboard
            activeMeetingKey={activeMeetingKey}
            setActiveMeetingKey={setActiveMeetingKey}
            activeSessionKey={activeSessionKey}
            setActiveSessionKey={setActiveSessionKey}
          />
        )}
        {activeTab === 'rosters' && <RostersView />}
        {activeTab === 'live' && (
          <div className="space-y-6">
            {liveSession ? <LiveLeaderboard /> : (
              <div className="flex flex-col items-center justify-center py-32 text-center">
                <div className="text-5xl mb-4">🏁</div>
                <h3 className="text-xl font-bold text-slate-200 uppercase tracking-widest">No Session Currently Live</h3>
                <p className="text-slate-500 mt-2 max-w-md mx-auto text-sm font-medium">
                  The track is currently quiet. We'll notify you as soon as the next official session begins.
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      {activeRace && (
        <RaceDetailModal
          race={activeRace}
          onClose={() => setActiveRace(null)}
          onSessionSelect={(session, round) => {
            console.log(`Analyzing ${session.name} for round ${round}`);
          }}
        />
      )}
    </div>
  );
}