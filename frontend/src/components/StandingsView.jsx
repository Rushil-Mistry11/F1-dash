import React, { useState, useEffect } from 'react';
import { apiService } from '../services/apiService';

export default function StandingsView() {
  const [standings, setStandings] = useState({ drivers: [], constructors: [], loading: true, error: null });

  useEffect(() => {
    async function loadData() {
      try {
        const data = await apiService.getStandings();
        setStandings({
          drivers: data.drivers || [],
          constructors: data.constructors || [],
          loading: false,
          error: null
        });
      } catch (err) {
        setStandings(prev => ({ ...prev, loading: false, error: err.message }));
      }
    }
    loadData();
  }, []);

  if (standings.loading) return <div className="text-center py-10 text-slate-500">Loading standings...</div>;
  if (standings.error) return <div className="text-center py-10 text-red-400">Error: {standings.error}</div>;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-[#11151f] rounded-xl border border-slate-900 p-4">
        <h2 className="text-sm font-black tracking-widest uppercase border-b border-slate-800 pb-2 mb-4 text-cyan-400">Driver Standings</h2>
        <div className="divide-y divide-slate-800/40 max-h-[70vh] overflow-y-auto pr-1">
          {standings.drivers.length > 0 ? (
            standings.drivers.map((d, idx) => (
              <div key={idx} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono font-bold text-slate-500 w-6">P{d.position}</span>
                  <div>
                    <div className="text-sm font-bold">{d.driverName}</div>
                    <div className="text-[11px] text-slate-400">{d.teamName}</div>
                  </div>
                </div>
                <div className="text-sm font-mono font-black text-slate-300">{d.points} PTS</div>
              </div>
            ))
          ) : (
            <div className="text-center py-10 text-slate-600 text-xs font-mono">No driver data available for 2026.</div>
          )}
        </div>
      </div>
      <div className="bg-[#11151f] rounded-xl border border-slate-900 p-4">
        <h2 className="text-sm font-black tracking-widest uppercase border-b border-slate-800 pb-2 mb-4 text-orange-400">Constructor Standings</h2>
        <div className="divide-y divide-slate-800/40 max-h-[70vh] overflow-y-auto pr-1">
          {standings.constructors.length > 0 ? (
            standings.constructors.map((c, idx) => (
              <div key={idx} className="flex items-center justify-between py-4">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono font-bold text-slate-500 w-6">P{c.position}</span>
                  <div className="text-sm font-bold text-slate-200">{c.teamName}</div>
                </div>
                <div className="text-sm font-mono font-black text-slate-300">{c.points} PTS</div>
              </div>
            ))
          ) : (
            <div className="text-center py-10 text-slate-600 text-xs font-mono">No constructor data available for 2026.</div>
          )}
        </div>
      </div>
    </div>
  );
}
