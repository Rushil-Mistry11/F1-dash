import React, { useState, useEffect } from 'react';
import { apiService } from '../services/apiService';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Legend } from 'recharts';

export default function SessionAnalyticsView({ session, roundId }) {
  const [data, setData] = useState({
    topLaps: [],
    telemetry: [],
    stints: [],
    pitStops: [],
    totalLaps: 0,
    loading: true,
    error: null
  });

  useEffect(() => {
    async function loadAnalytics() {
      setData(prev => ({ ...prev, loading: true, error: null }));
      try {
        const sessionKey = await apiService.getSessionKey(session.type, session.utc_datetime);
        if (!sessionKey) throw new Error(`No session key found for ${session.type} on ${session.utc_datetime || 'this date'}`);

        const [laps, stints] = await Promise.all([
          apiService.getSessionLaps(sessionKey),
          apiService.getSessionStints(sessionKey)
        ]);

        // 1. Process Top 3 Laps
        const lapTimes = laps.map(l => ({
          driver: `Driver ${l.driver_number}`,
          time: l.lap_duration
        })).sort((a, b) => a.time - b.time).slice(0, 3);

        // 2. Process Telemetry for the fastest driver
        const fastestDriverNum = laps.sort((a, b) => a.lap_duration - b.lap_duration)[0]?.driver_number;
        let telemetryData = [];
        if (fastestDriverNum) {
          const telemetry = await apiService.getDriverTelemetry(sessionKey, fastestDriverNum);
          telemetryData = telemetry.map((t, idx) => ({
            index: idx,
            speed: t.speed,
            brake: t.brake,
            throttle: t.throttle
          }));
        }

        // 3. Race specific data
        let pitStops = [];
        let totalLaps = 0;
        if (session.type === 'Race') {
          pitStops = await apiService.getPitStops(roundId);
          totalLaps = Math.max(...laps.map(l => l.lap_number), 0);
        }

        setData({
          topLaps: lapTimes,
          telemetry: telemetryData,
          stints: stints,
          pitStops: pitStops,
          totalLaps: totalLaps,
          loading: false,
          error: null
        });
      } catch (err) {
        setData(prev => ({ ...prev, loading: false, error: err.message }));
      }
    }
    loadAnalytics();
  }, [session, roundId]);

  if (data.loading) return <div className="flex items-center justify-center h-full py-20 text-slate-500 font-mono text-xs">SYNCING SESSION DATA...</div>;
  if (data.error) return <div className="flex items-center justify-center h-full py-20 text-red-400 text-center px-4 font-mono text-xs">{data.error}</div>;

  return (
    <div className="space-y-8">
      {/* TOP 3 LAPS CHART */}
      <section className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl">
        <h3 className="text-xs font-black uppercase tracking-widest text-cyan-400 mb-6">Top 3 Fastest Laps</h3>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.topLaps}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="driver" stroke="#64748b" fontSize={10} />
              <YAxis stroke="#64748b" fontSize={10} domain={['auto', 'auto']} />
              <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', color: '#f1f5f9', fontSize: 10 }} />
              <Bar dataKey="time" fill="#ef4444" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* TELEMETRY CHART */}
      <section className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl">
        <h3 className="text-xs font-black uppercase tracking-widest text-emerald-400 mb-6">Fastest Driver Telemetry</h3>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.telemetry}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="index" hide />
              <YAxis stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', color: '#f1f5f9', fontSize: 10 }} />
              <Legend verticalAlign="top" height={36} />
              <Line type="monotone" dataKey="speed" stroke="#ef4444" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="brake" stroke="#3b82f6" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="throttle" stroke="#10b981" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* TYRE STRATEGY & LAPS TABLE */}
      <section className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl">
        <h3 className="text-xs font-black uppercase tracking-widest text-orange-400 mb-6">Driver Tyre Compounds & Stints</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950 text-slate-500 border-b border-slate-800 uppercase tracking-wider">
              <tr>
                <th className="p-3">Driver</th>
                <th className="p-3 text-center">Stint Laps</th>
                <th className="p-3 text-center">Compound</th>
                <th className="p-3 text-right">Tyre Age</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/40">
              {data.stints.map((s, idx) => (
                <tr key={idx} className="hover:bg-slate-800/20">
                  <td className="p-3 text-slate-300">Driver {s.driver_number}</td>
                  <td className="p-3 text-center text-slate-400">{s.stint_end_lap - s.stint_start_lap + 1}</td>
                  <td className="p-3 text-center font-bold text-orange-400">{s.compound}</td>
                  <td className="p-3 text-right text-slate-400">{s.tyre_life} laps</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* RACE SPECIFICS */}
      {session.type === 'Race' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl">
            <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4">Race Stats</h3>
            <div className="flex justify-between items-center">
              <span className="text-sm text-slate-500">Total Laps Completed:</span>
              <span className="text-lg font-mono font-bold text-white">{data.totalLaps}</span>
            </div>
          </div>
          <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl">
            <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4">Pit Stop Log</h3>
            <div className="max-h-32 overflow-y-auto space-y-2">
              {data.pitStops.length > 0 ? (
                data.pitStops.map((p, idx) => (
                  <div key={idx} className="flex justify-between text-[10px] font-mono border-b border-slate-800 py-1">
                    <span className="text-slate-400">Lap {p.stop}</span>
                    <span className="text-emerald-400">{p.duration}s</span>
                  </div>
                ))
              ) : (
                <div className="text-slate-600 text-center py-2">No pit stop data available.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
