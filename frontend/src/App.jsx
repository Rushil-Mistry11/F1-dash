import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import { socketService } from './services/socketService';
import LiveTimingTab from './components/LiveTimingTab';
import StandingsView from './components/StandingsView';
import CalendarView from './components/CalendarView';
import RaceDetailModal from './components/RaceDetailModal';
import F1WeekendDashboard from './components/F1WeekendDashboard';
import RostersView from './components/RostersView';
import KnowAboutF1 from './components/KnowAboutF1';
import { API_URL } from './config';

const socket = io(API_URL);

export default function App() {
  const [activeTab, setActiveTab] = useState('standings');
  const [activeRace, setActiveRace] = useState(null);
  const [liveSession, setLiveSession] = useState(null);
  const [isStreamLive, setIsStreamLive] = useState(false);

  const [activeMeetingKey, setActiveMeetingKey] = useState(null);
  const [activeSessionKey, setActiveSessionKey] = useState(null);

  const navigateToSession = (meetingKey, sessionKey) => {
    setActiveMeetingKey(meetingKey);
    setActiveSessionKey(sessionKey);
    setActiveTab('weekend');
  };

  // Real-time socket listener for the navbar Live dot
  useEffect(() => {
    const handleLiveStatus = (statusPayload) => {
      setIsStreamLive(Boolean(statusPayload?.isLive));
    };

    const handleTelemetry = () => {
      setIsStreamLive(true);
    };

    socket.on('f1-live-status', handleLiveStatus);
    socket.on('f1-telemetry', handleTelemetry);
    socket.emit('request-live-snapshot');

    return () => {
      socket.off('f1-live-status', handleLiveStatus);
      socket.off('f1-telemetry', handleTelemetry);
    };
  }, []);

  useEffect(() => {
    const checkLiveStatus = async () => {
      try {
        const res = await fetch(`${API_URL}/api/current-live-session`);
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
    const interval = setInterval(checkLiveStatus, 300000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (activeTab === 'live' && liveSession) {
      socketService.joinSession(liveSession.round, liveSession.type);
    } else if (activeTab !== 'live') {
      socketService.leaveSession();
    }
    return () => socketService.leaveSession();
  }, [activeTab, liveSession]);

  const isAnyLive = isStreamLive || Boolean(liveSession);

  return (
    <div className="bg-slate-950 text-slate-100 min-h-screen p-6 font-sans">
      <header className="max-w-6xl mx-auto border-b border-slate-900 pb-4 mb-6 flex flex-col lg:flex-row justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-black text-red-500 tracking-wider">🏎️ F1 2026 HUB</h1>
          <p className="text-xs text-slate-400 mt-0.5">Professional Analytics & Season Standings</p>
        </div>
        <div className="bg-slate-900 p-1 rounded-xl border border-slate-800 flex gap-1 overflow-x-auto max-w-full">
          <button
            onClick={() => setActiveTab('standings')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${activeTab === 'standings' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            📊 Standings
          </button>
          <button
            onClick={() => setActiveTab('calendar')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${activeTab === 'calendar' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            🗓️ Calendar
          </button>
          <button
            onClick={() => setActiveTab('weekend')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${activeTab === 'weekend' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            🏁 Weekend
          </button>
          <button
            onClick={() => setActiveTab('rosters')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${activeTab === 'rosters' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            👥 Rosters
          </button>
          <button
            onClick={() => setActiveTab('guide')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${activeTab === 'guide' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            📘 Know About F1
          </button>
          <button
            onClick={() => setActiveTab('live')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold uppercase transition-all relative flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'live'
                ? 'bg-red-600 text-white'
                : 'text-slate-400 hover:text-white'
            } ${isAnyLive ? 'border border-emerald-500/50' : ''}`}
          >
            <span className={`w-2 h-2 rounded-full ${isAnyLive ? 'bg-emerald-400 animate-ping' : 'bg-slate-600'}`}></span>
            <span>Live</span>
          </button>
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
        {activeTab === 'guide' && <KnowAboutF1 onNavigateTab={setActiveTab} />}
        {activeTab === 'live' && <LiveTimingTab apiLiveSession={liveSession} />}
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