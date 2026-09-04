import React, { useEffect, useState } from 'react';
import { Activity, Flame, Zap } from 'lucide-react';
import { socketService } from '../services/socketService';

function LiveLeaderboard() {
  const [driverRegistry, setDriverRegistry] = useState({});
  const [masterGridState, setMasterGridState] = useState({});
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    // Monitor connection state
    const socket = socketService.connect();

    const handleConnect = () => setIsLive(true);
    const handleDisconnect = () => setIsLive(false);

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);

    // 1. Process driver profiles
    const unsubDrivers = socketService.onF1Drivers((liveDriverPayload) => {
      if (!liveDriverPayload) return;

      const dynamicRegistry = {};
      Object.keys(liveDriverPayload).forEach((number) => {
        const driver = liveDriverPayload[number];

        const firstName = driver.FirstName ? (driver.FirstName.length === 1 ? driver.FirstName : driver.FirstName.charAt(0) + ".") : "";
        const lastName = driver.LastName || `Driver #${number}`;
        const fullName = firstName ? `${firstName} ${lastName}` : lastName;

        dynamicRegistry[number] = {
          name: fullName,
          tla: driver.Tla || "UNK",
          team: driver.TeamName || "F1 Entry",
          color: driver.TeamColor ? `#${driver.TeamColor}` : '#cbd5e1'
        };
      });

      setDriverRegistry(dynamicRegistry);
    });

    // 2. Live telemetry deep-merge
    const unsubTelemetry = socketService.onF1Telemetry((deltaLines) => {
      if (!deltaLines) return;

      setMasterGridState((previousState) => {
        const updatedState = { ...previousState };

        Object.keys(deltaLines).forEach((driverNum) => {
          const incomingDelta = deltaLines[driverNum];

          updatedState[driverNum] = {
            ...updatedState[driverNum],
            ...incomingDelta,
            LastLapTime: incomingDelta.LastLapTime || updatedState[driverNum]?.LastLapTime,
            BestLapTime: incomingDelta.BestLapTime || updatedState[driverNum]?.BestLapTime
          };
        });

        return updatedState;
      });
    });

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      unsubDrivers();
      unsubTelemetry();
    };
  }, []);

  const sortedLeaderboard = Object.keys(masterGridState).map((driverNum) => {
    const rawLine = masterGridState[driverNum];
    const info = driverRegistry[driverNum] || {
      name: `Driver #${driverNum}`,
      tla: "---",
      team: "Loading Profile...",
      color: "#475569"
    };

    return {
      number: driverNum,
      name: info.name,
      tla: info.tla,
      team: info.team,
      teamColor: info.color,
      position: parseInt(rawLine.Position) || 99,
      laps: rawLine.NumberOfLaps || 0,
      lastLap: rawLine.LastLapTime?.Value || "--:--",
      bestLap: rawLine.BestLapTime?.Value || "--:--",
      gap: rawLine.GapToLeader || rawLine.IntervalToPositionNext || "--"
    };
  }).sort((a, b) => a.position - b.position);

  return (
    <div className="w-full space-y-6">
      {/* HEADER HUD */}
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-800/80 pb-6 mb-8 gap-4">
        <div className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${isLive ? 'bg-emerald-500 animate-ping' : 'bg-red-500'}`} />
          <h2 className="text-2xl font-black uppercase tracking-wider text-white">
            Pitwall <span className="text-red-500">Live</span> Stream
          </h2>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl px-5 py-2.5 flex items-center gap-3 shadow-lg">
          <Activity className={`w-5 h-5 ${isLive ? 'text-emerald-400 animate-pulse' : 'text-rose-500'}`} />
          <div>
            <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">Network State</div>
            <div className="text-sm font-extrabold text-slate-100">{isLive ? "ONLINE (DIRECT F1)" : "DISCONNECTED"}</div>
          </div>
        </div>
      </header>

      {/* MONITOR BOARD */}
      <div className="bg-slate-900/60 border border-slate-800/60 shadow-2xl rounded-2xl overflow-hidden backdrop-blur-md">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-950/80 border-b border-slate-800/80 text-slate-400 text-[11px] font-bold uppercase tracking-wider">
              <tr>
                <th className="py-4 px-6 text-center w-16">POS</th>
                <th className="py-4 px-6">DRIVER</th>
                <th className="py-4 px-6">CONSTRUCTOR</th>
                <th className="py-4 px-6 text-center">LAPS</th>
                <th className="py-4 px-6 text-right">LAST LAP</th>
                <th className="py-4 px-6 text-right text-emerald-400">BEST LAP</th>
                <th className="py-4 px-6 text-right">GAP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/40 font-mono text-sm">
              {sortedLeaderboard.length > 0 ? (
                sortedLeaderboard.map((row, idx) => (
                  <tr key={row.number} className="hover:bg-slate-800/20 transition-colors group">
                    <td className="py-4 px-6 text-center font-black">
                      <span className="inline-block px-2 py-0.5 rounded text-xs min-w-6 bg-slate-950 text-slate-400 border border-slate-800/60">
                        {row.position !== 99 ? row.position : idx + 1}
                      </span>
                    </td>
                    <td className="py-4 px-6 font-bold text-slate-100 tracking-wide flex items-center gap-3">
                      <span
                        className="w-1 h-5 rounded-full block"
                        style={{ backgroundColor: row.teamColor }}
                      />
                      <div>
                        <span className="group-hover:text-red-400 transition-colors">{row.name}</span>
                        <span className="text-[11px] text-slate-500 font-bold uppercase tracking-wider ml-2 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800/40 font-sans">
                          {row.tla}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-slate-400 font-medium font-sans text-xs">{row.team}</td>
                    <td className="py-4 px-6 text-center font-bold text-slate-300">{row.laps}</td>
                    <td className="py-4 px-6 text-right text-slate-300">{row.lastLap}</td>
                    <td className="py-4 px-6 text-right text-emerald-400 font-bold">
                      <div className="flex items-center justify-end gap-1.5">
                        <Zap className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 text-emerald-400 transition-opacity" />
                        <span>{row.bestLap}</span>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-right text-slate-400 text-xs font-semibold">{row.gap}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="py-24 text-center font-sans text-slate-500">
                    <div className="flex flex-col items-center justify-center gap-4">
                      <Flame className="w-8 h-8 text-slate-700 animate-bounce" />
                      <div>
                        <p className="font-bold text-slate-300 text-base">Awaiting Active Track Circuits...</p>
                        <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 leading-relaxed">
                          Websocket link connected. Waiting for active car track loops to stream timing packets down.
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default LiveLeaderboard;
