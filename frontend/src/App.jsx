import React, { useState, useEffect } from 'react';
import { socketService } from './services/socketService';
import LiveLeaderboard from './components/LiveLeaderboard';

export default function App() {
  const [activeTab, setActiveTab] = useState('standings');
  const [standings, setStandings] = useState({ drivers: [], constructors: [] });
  const [schedule, setSchedule] = useState([]);
  const [sessionPayload, setSessionPayload] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [activeSessionModal, setActiveSessionModal] = useState(null);
  const [liveSession, setLiveSession] = useState(null);

  useEffect(() => {
    fetch('http://localhost:5000/api/standings')
      .then(res => res.json())
      .then(data => setStandings(data))
      .catch(err => console.error('Error fetching standings:', err));

    fetch('http://localhost:5000/api/schedule')
      .then(res => res.json())
      .then(data => setSchedule(data))
      .catch(err => console.error('Error fetching schedule:', err));

    // Verify socket connectivity
    socketService.connect();

    // Poll for live session status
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

  // Utility to convert standard global inputs into readable local IST time strings
  const formatToIST = (utcString) => {
    try {
      const parsedDate = new Date(utcString);
      return parsedDate.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
    } catch (e) {
      return utcString;
    }
  };

  const openSessionDetails = async (session, roundId) => {
    const isPending = new Date(session.utc_datetime) > new Date();

    const contextModal = {
      ...session,
      roundId,
      isPending,
      formattedIST: formatToIST(session.utc_datetime)
    };

    setActiveSessionModal(contextModal);

    if (isPending) {
      setSessionPayload({ type: session.type, data: [], pending: true });
      return;
    }

    setModalLoading(true);
    setSessionPayload(null);
    try {
      const queryParams = new URLSearchParams({ type: session.type });
      const res = await fetch(`http://localhost:5000/api/results/${roundId}?${queryParams}`);
      const parsedRes = await res.json();

      setSessionPayload({ ...parsedRes, isLive: false });
    } catch (err) {
      console.error('Error recovering session timeline data:', err);
      setSessionPayload({ type: session.type, data: [], pending: false });
    } finally {
      setModalLoading(false);
    }
  };

  return (
    <div className="bg-slate-950 text-slate-100 min-h-screen p-6 font-sans">
      <header className="max-w-6xl mx-auto border-b border-slate-900 pb-4 mb-6 flex flex-col sm:flex-row justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-black text-red-500 tracking-wider">🏎️ F1 HUB SUITE</h1>
          <p className="text-xs text-slate-400 mt-0.5">Live 2026 Standings & IST Weekend Timeline</p>
        </div>
        <div className="bg-slate-900 p-1 rounded-xl border border-slate-800 flex gap-1">
          <button onClick={() => setActiveTab('standings')} className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all ${activeTab === 'standings' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}>📊 Standings</button>
          <button onClick={() => setActiveTab('schedule')} className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all ${activeTab === 'schedule' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'}`}>🗓️ Schedule (IST)</button>
          {liveSession && (
            <button
              onClick={() => setActiveTab('live')}
              className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all relative flex items-center gap-2 ${activeTab === 'live' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'} ${liveSession ? 'animate-pulse border border-red-500/50' : ''}`}
            >
              <span className="w-2 h-2 bg-red-500 rounded-full animate-ping absolute left-2 top-1/2 -translate-y-1/2"></span>
              <span className="ml-2">🔴 Live</span>
            </button>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto">
        {activeTab === 'standings' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Drivers */}
            <div className="bg-[#11151f] rounded-xl border border-slate-900 p-4">
              <h2 className="text-sm font-black tracking-widest uppercase border-b border-slate-800 pb-2 mb-4 text-cyan-400">Driver Standings</h2>
              <div className="divide-y divide-slate-800/40 max-h-[70vh] overflow-y-auto pr-1">
                {standings.drivers.map(driver => (
                  <div key={driver.driverNumber} className="flex items-center justify-between py-3">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono font-bold text-slate-500 w-6">P{driver.position}</span>
                      <div>
                        <div className="text-sm font-bold">{driver.driverName} <span className="text-[10px] text-slate-500 font-mono">#{driver.driverNumber}</span></div>
                        <div className="text-[11px] text-slate-400">{driver.teamName}</div>
                      </div>
                    </div>
                    <div className="text-sm font-mono font-black text-slate-300">{driver.points} PTS</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Constructors */}
            <div className="bg-[#11151f] rounded-xl border border-slate-900 p-4">
              <h2 className="text-sm font-black tracking-widest uppercase border-b border-slate-800 pb-2 mb-4 text-orange-400">Constructor Standings</h2>
              <div className="divide-y divide-slate-800/40 max-h-[70vh] overflow-y-auto pr-1">
                {standings.constructors.map(team => (
                  <div key={team.teamName} className="flex items-center justify-between py-4">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono font-bold text-slate-500 w-6">P{team.position}</span>
                      <div className="text-sm font-bold text-slate-200">{team.teamName}</div>
                    </div>
                    <div className="text-sm font-mono font-black text-slate-300">{team.points} PTS</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : activeTab === 'live' ? (
          <div className="space-y-6">
            {liveSession ? (
              <LiveLeaderboard />
            ) : (
              <div className="flex flex-col items-center justify-center py-32 text-center">
                <div className="text-5xl mb-4">🏁</div>
                <h3 className="text-xl font-bold text-slate-200 uppercase tracking-widest">No Session Currently Live</h3>
                <p className="text-slate-500 mt-2 max-w-md mx-auto text-sm font-medium">
                  The track is currently quiet. We'll notify you as soon as the next official session begins.
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {schedule.map(gp => (
              <div key={gp.round} className="bg-[#11151f] rounded-xl border border-slate-900 p-4 flex flex-col justify-between">
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-100">Round {gp.round}: {gp.raceName}</h3>
                    <p className="text-xs text-slate-500">{gp.circuitName} ({gp.locality}, {gp.country})</p>
                  </div>
                </div>
                <div className="space-y-2">
                  {gp.sessions.map((s, idx) => (
                    <div key={idx} onClick={() => openSessionDetails(s, gp.round)} className="bg-slate-950 hover:bg-slate-900 border border-slate-900 p-3 rounded-lg flex flex-col sm:flex-row justify-between items-start sm:items-center cursor-pointer transition-all gap-1">
                      <div>
                        <div className="text-xs font-bold text-slate-200">{s.name}</div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">🇮🇳 {formatToIST(s.utc_datetime)}</div>
                      </div>
                      <span className="text-[9px] font-mono bg-red-950/40 border border-red-900/40 text-red-400 px-2 py-1 rounded self-end sm:self-auto">DATA ➔</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Grid Breakdowns Modal */}
      {activeSessionModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#11151f] rounded-xl border border-slate-800 max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            
            <div className="p-4 bg-[#151b26] border-b border-slate-800 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black text-slate-100 uppercase tracking-wide">{activeSessionModal.name} - Round {activeSessionModal.roundId}</h2>
              </div>
              <p className="text-[11px] font-mono text-slate-400 hidden sm:block">Scheduled Time (IST): {activeSessionModal.formattedIST}</p>
              <button onClick={() => {
                setActiveSessionModal(null);
                setSessionPayload(null);
                socketService.leaveSession();
              }} className="bg-slate-800 text-slate-400 w-7 h-7 rounded-full flex items-center justify-center text-xs hover:text-white">✕</button>
            </div>

            <div className="p-4 overflow-y-auto flex-1">
              {activeSessionModal.isPending ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="text-3xl mb-2">⏳</div>
                  <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wide">Session Has Not Started</h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">This event is scheduled to go live on <span className="text-red-400 font-mono font-bold">{activeSessionModal.formattedIST} IST</span>. Live data feeds will activate instantly upon track verification.</p>
                </div>
              ) : modalLoading ? (
                <div className="flex flex-col items-center justify-center py-12 gap-2">
                  <div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin"></div>
                  <span className="text-[10px] font-mono text-slate-500">SYNCING CLASSIFICATION SHEETS...</span>
                </div>
              ) : sessionPayload && sessionPayload.data?.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs font-mono">
                    
                    {/* QUALIFYING HEADERS */}
                    {sessionPayload.type === 'qualifying' && (
                      <thead>
                        <tr className="bg-slate-950 text-[10px] text-slate-500 border-b border-slate-800 uppercase tracking-wider">
                          <th className="p-3 text-center w-12">Pos</th>
                          <th className="p-3">Driver</th>
                          <th className="p-3">Team</th>
                          <th className="p-3 text-center">Q1</th>
                          <th className="p-3 text-center">Q2</th>
                          <th className="p-3 text-center">Q3</th>
                        </tr>
                      </thead>
                    )}

                    {/* SPRINT & RACE HEADERS */}
                    {(sessionPayload.type === 'race' || sessionPayload.type === 'sprint') && (
                      <thead>
                        <tr className="bg-slate-950 text-[10px] text-slate-500 border-b border-slate-800 uppercase tracking-wider">
                          <th className="p-3 text-center w-12">Pos</th>
                          <th className="p-3">Driver</th>
                          <th className="p-3">Team</th>
                          <th className="p-3 text-center">Laps Done</th>
                          <th className="p-3 text-center">Time/Gap</th>
                          <th className="p-3 text-center">Pts</th>
                          <th className="p-3 text-right">Status</th>
                        </tr>
                      </thead>
                    )}

                    <tbody className="divide-y divide-slate-800/40">
                      {sessionPayload.data.map((driver, idx) => (
                        <tr key={idx} className="hover:bg-slate-900/30 h-11">
                          <td className="p-3 text-center font-bold text-slate-400">{driver.position ?? '--'}</td>
                          <td className="p-3 font-sans font-extrabold text-slate-200">
                            {driver.driver_name} <span className="text-[10px] font-mono text-slate-500 font-normal">#{driver.driver_number}</span>
                          </td>
                          <td className="p-3 font-sans text-slate-400">{driver.team_name}</td>
                          
                          {/* Qual View */}
                          {sessionPayload.type === 'qualifying' && (
                            <>
                              <td className="p-3 text-center text-slate-400">{driver.q1}</td>
                              <td className="p-3 text-center text-slate-400">{driver.q2}</td>
                              <td className="p-3 text-center text-cyan-400 font-bold">{driver.q3}</td>
                            </>
                          )}

                          {/* Race/Sprint View */}
                          {(sessionPayload.type === 'race' || sessionPayload.type === 'sprint') && (
                            <>
                              <td className="p-3 text-center text-slate-400">{driver.number_of_laps}</td>
                              <td className="p-3 text-center text-slate-300 font-semibold">{driver.total_time}</td>
                              <td className="p-3 text-center text-emerald-400 font-bold">+{driver.points}</td>
                              <td className="p-3 text-right">
                                <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${driver.status === 'Finished' ? 'bg-emerald-950/50 text-emerald-400' : 'bg-slate-900 text-slate-400'}`}>
                                  {driver.status}
                                </span>
                              </td>
                            </>
                          )}

                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-12 text-xs text-slate-500 uppercase tracking-wider font-bold">No historical data logs recovered for this round.</div>
              )}
            </div>

          </div>
        </div>
      )}
    </div>
  );
}