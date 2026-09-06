import React, { useState, useEffect } from 'react';
import { apiService } from '../services/apiService';

export default function CalendarView({ onRaceClick }) {
  const [schedule, setSchedule] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function loadCalendar() {
      try {
        const data = await apiService.getSeasonCalendar();
        // Backend returns structuralSchedule array directly
        setSchedule(data || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    loadCalendar();
  }, []);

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

  if (loading) return <div className="text-center py-10 text-slate-500">Loading 2026 Calendar...</div>;
  if (error) return <div className="text-center py-10 text-red-400">Error: {error}</div>;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {schedule.length > 0 ? (
        schedule.map((race) => (
          <div
            key={race.round}
            onClick={() => onRaceClick(race)}
            className="bg-[#11151f] rounded-xl border border-slate-900 p-4 hover:border-red-500/50 transition-all cursor-pointer group"
          >
            <div className="flex justify-between items-start mb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-100 group-hover:text-red-400 transition-colors">Round {race.round}: {race.raceName}</h3>
                <p className="text-xs text-slate-500">{race.circuitName} ({race.locality}, {race.country})</p>
              </div>
            </div>
            <div className="flex justify-between items-center mt-4">
              <div className="text-[11px] font-mono text-slate-400">🇮🇳 {formatToIST(race.sessions?.[0]?.utc_datetime || 'TBD')}</div>
              <span className="text-[9px] font-mono bg-red-950/40 border border-red-900/40 text-red-400 px-2 py-1 rounded">DETAILS ➔</span>
            </div>
          </div>
        ))
      ) : (
        <div className="col-span-full text-center py-10 text-slate-600 text-xs font-mono">No race data available for 2026.</div>
      )}
    </div>
  );
}
