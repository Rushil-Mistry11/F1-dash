
import React, { useState, useEffect } from 'react';
import { socketService } from './services/socketService';
import LiveTimingTab from './components/LiveTimingTab';
import StandingsView from './components/StandingsView';
import CalendarView from './components/CalendarView';
import RaceDetailModal from './components/RaceDetailModal';
import F1WeekendDashboard from './components/F1WeekendDashboard';
import RostersView from './components/RostersView';
import KnowAboutF1 from './components/KnowAboutF1';

export default function App() {
  const [activeTab, setActiveTab] = useState('standings');
  const [seasonYear, setSeasonYear] = useState(2026);

  const [activeRace, setActiveRace] = useState(null);
  const [liveSession, setLiveSession] = useState(null);
  const [isStreamLive, setIsStreamLive] = useState(false);

  const [activeMeetingKey, setActiveMeetingKey] = useState(null);
  const [activeSessionKey, setActiveSessionKey] = useState(null);

  const handleSeasonChange = (year) => {
    setSeasonYear(Number(year));
    setActiveMeetingKey(null);
    setActiveSessionKey(null);
  };

  const navigateToSession = (meetingKey, sessionKey) => {
    setActiveMeetingKey(meetingKey);
    setActiveSessionKey(sessionKey);
    setActiveTab('weekend');
  };

  // Socket listener
  useEffect(() => {
    const socket = socketService.connect();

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

  // Existing live-session polling
  useEffect(() => {
    const checkLiveStatus = async () => {
      try {
        const res = await fetch(
          'http://localhost:5000/api/current-live-session'
        );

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

  const isAnyLive = isStreamLive || Boolean(liveSession);

  const navItems = [
    { id: 'standings', label: '📊 Standings' },
    { id: 'calendar', label: '🗓️ Calendar' },
    { id: 'weekend', label: '🏁 Weekend' },
    { id: 'rosters', label: '👥 Rosters' },
    { id: 'guide', label: '📘 Know About F1' }
  ];

  return (
    <div className="w-full min-h-screen min-w-0 bg-slate-950 text-slate-100 font-sans overflow-x-clip">

      {/* Main page wrapper */}
      <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-8">

        {/* Header */}
        <header className="w-full min-w-0 border-b border-slate-900 py-4 mb-6">

          {/* Top header row */}
          <div className="flex flex-row items-center justify-between gap-3 mb-4">

            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black text-red-500 tracking-wider">
                🏎️ F1 HUB
              </h1>

              <p className="text-[10px] sm:text-xs text-slate-400 mt-1">
                Professional Analytics & Season Standings
              </p>
            </div>

            {/* Season selector */}
            <div className="shrink-0 flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-2.5 sm:px-3 py-2">

              <span className="text-[10px] sm:text-xs text-slate-400 font-bold uppercase">
                Season
              </span>

              <select
                value={seasonYear}
                onChange={(e) => handleSeasonChange(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-bold text-white outline-none cursor-pointer"
              >
                <option value={2026} className="bg-slate-900">2026</option>
                <option value={2025} className="bg-slate-900">2025</option>
                <option value={2024} className="bg-slate-900">2024</option>
              </select>

            </div>
          </div>

          {/* Responsive navigation */}
          <nav className="w-full min-w-0">

            <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 overflow-x-auto whitespace-nowrap">

              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`shrink-0 px-3 py-2.5 rounded-lg text-[10px] sm:text-xs font-bold uppercase transition-all ${
                    activeTab === item.id
                      ? 'bg-red-600 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}

              {/* Live tab */}
              <button
                onClick={() => setActiveTab('live')}
                className={`shrink-0 px-3 py-2.5 rounded-lg text-[10px] sm:text-xs font-bold uppercase transition-all flex items-center gap-2 ${
                  activeTab === 'live'
                    ? 'bg-red-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                } ${isAnyLive ? 'border border-emerald-500/50' : ''}`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isAnyLive
                      ? 'bg-emerald-400 animate-pulse'
                      : 'bg-slate-600'
                  }`}
                />
                Live
              </button>

            </div>
          </nav>

        </header>

        {/* Main content */}
        <main className="w-full min-w-0 pb-8">

          {activeTab === 'standings' && (
            <StandingsView year={seasonYear} />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              year={seasonYear}
              onRaceClick={(race) => setActiveRace(race)}
              navigateToSession={navigateToSession}
            />
          )}

          {activeTab === 'weekend' && (
            <F1WeekendDashboard
              year={seasonYear}
              activeMeetingKey={activeMeetingKey}
              setActiveMeetingKey={setActiveMeetingKey}
              activeSessionKey={activeSessionKey}
              setActiveSessionKey={setActiveSessionKey}
            />
          )}

          {activeTab === 'rosters' && <RostersView />}

          {activeTab === 'guide' && (
            <KnowAboutF1 onNavigateTab={setActiveTab} />
          )}

          {activeTab === 'live' && (
            <LiveTimingTab apiLiveSession={liveSession} />
          )}

        </main>

        {/* Race modal */}
        {activeRace && (
          <RaceDetailModal
            race={activeRace}
            onClose={() => setActiveRace(null)}
            onSessionSelect={(session, round) => {
              console.log(
                `Analyzing ${session.name} for round ${round}`
              );
            }}
          />
        )}

      </div>
    </div>
  );
}
