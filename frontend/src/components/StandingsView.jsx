import React, { useState, useEffect } from 'react';
import { apiService } from '../services/apiService';

export default function StandingsView({ year = 2026 }) {
  const [standings, setStandings] = useState({
    drivers: [],
    constructors: [],
    loading: true,
    error: null
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setStandings({
        drivers: [],
        constructors: [],
        loading: true,
        error: null
      });

      try {
        const data = await apiService.getStandings(year);

        if (!cancelled) {
          setStandings({
            drivers: data.drivers || [],
            constructors: data.constructors || [],
            loading: false,
            error: null
          });
        }
      } catch (err) {
        if (!cancelled) {
          setStandings(prev => ({
            ...prev,
            loading: false,
            error: err.message
          }));
        }
      }
    }

    loadData();

    return () => {
      cancelled = true;
    };
  }, [year]);

  if (standings.loading) {
    return (
      <div className="text-center py-10 text-slate-500">
        Loading {year} standings...
      </div>
    );
  }

  if (standings.error) {
    return (
      <div className="text-center py-10 text-red-400">
        Error: {standings.error}
      </div>
    );
  }

  return (
    <div className="space-y-4">

      <h2 className="text-lg font-black text-white">
        {year} Season Standings
      </h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* Driver standings */}
        <div className="bg-[#11151f] rounded-xl border border-slate-900 p-4">

          <h2 className="text-sm font-black tracking-widest uppercase border-b border-slate-800 pb-2 mb-4 text-cyan-400">
            Driver Standings
          </h2>

          <div className="divide-y divide-slate-800/40 max-h-[70vh] overflow-y-auto pr-1">

            {standings.drivers.length > 0 ? (
              standings.drivers.map((driver, idx) => (
                <div
                  key={`${driver.driverName}-${idx}`}
                  className="flex items-center justify-between py-3"
                >
                  <div className="flex items-center gap-3">

                    <span className="text-xs font-mono font-bold text-slate-500 w-6">
                      P{driver.position}
                    </span>

                    <div>
                      <div className="text-sm font-bold">
                        {driver.driverName}
                      </div>

                      <div className="text-[11px] text-slate-400">
                        {driver.teamName}
                      </div>
                    </div>

                  </div>

                  <div className="text-sm font-mono font-black text-slate-300">
                    {driver.points} PTS
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-10 text-slate-600 text-xs font-mono">
                No driver data available for {year}.
              </div>
            )}

          </div>
        </div>

        {/* Constructor standings */}
        <div className="bg-[#11151f] rounded-xl border border-slate-900 p-4">

          <h2 className="text-sm font-black tracking-widest uppercase border-b border-slate-800 pb-2 mb-4 text-orange-400">
            Constructor Standings
          </h2>

          <div className="divide-y divide-slate-800/40 max-h-[70vh] overflow-y-auto pr-1">

            {standings.constructors.length > 0 ? (
              standings.constructors.map((constructor, idx) => (
                <div
                  key={`${constructor.teamName}-${idx}`}
                  className="flex items-center justify-between py-4"
                >
                  <div className="flex items-center gap-3">

                    <span className="text-xs font-mono font-bold text-slate-500 w-6">
                      P{constructor.position}
                    </span>

                    <div className="text-sm font-bold text-slate-200">
                      {constructor.teamName}
                    </div>

                  </div>

                  <div className="text-sm font-mono font-black text-slate-300">
                    {constructor.points} PTS
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-10 text-slate-600 text-xs font-mono">
                No constructor data available for {year}.
              </div>
            )}

          </div>
        </div>

      </div>
    </div>
  );
}