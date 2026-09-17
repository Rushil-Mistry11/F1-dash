import React, { useState, useEffect, useMemo } from 'react';
import { Users, ImageOff } from 'lucide-react';
import { apiService } from '../services/apiService';

const ROSTER_SESSION_KEY = 11230;

const hexColor = (teamColour) => {
  if (!teamColour) return '#475569';
  return teamColour.startsWith('#') ? teamColour : `#${teamColour}`;
};

// OpenF1 and Jolpica (Ergast) name the same team differently often enough
// that exact-string matching between the two silently fails for most teams
// — e.g. OpenF1 "Red Bull Racing" vs Jolpica "Red Bull", "RB" vs "RB F1
// Team", "Alpine" vs "Alpine F1 Team". Normalize both sides before matching
// so standings-based ordering actually takes effect.
const TEAM_ALIASES = {
  'kick sauber': 'sauber',
  'stake sauber': 'sauber',
  'stake f1 kick sauber': 'sauber',
};

const normalizeTeamName = (name) => {
  const base = (name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(f1|team|racing|aramco|cognizant|works|honda|rbpt|for|the)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return TEAM_ALIASES[base] || base;
};

function DriverAvatar({ url, name }) {
  const [failed, setFailed] = useState(false);
  const initials = (name || '?')
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  if (!url || failed) {
    return (
      <div className="w-16 h-16 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-500 font-black text-sm shrink-0">
        {initials || <ImageOff size={18} />}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={name}
      onError={() => setFailed(true)}
      className="w-16 h-16 rounded-full object-cover bg-slate-800 border border-slate-700 shrink-0"
    />
  );
}

function DriverCard({ driver }) {
  const displayName = driver.full_name
    ? driver.full_name
        .split(' ')
        .map((word, i) => (i === 0 ? word.charAt(0) + word.slice(1).toLowerCase() : word))
        .join(' ')
    : driver.broadcast_name || `Driver #${driver.driver_number}`;

  return (
    <div className="flex items-center gap-4 p-3 rounded-lg bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 transition-colors">
      <DriverAvatar url={driver.headshot_url} name={driver.full_name || driver.broadcast_name} />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-white truncate">{displayName}</span>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <span className="text-[10px] font-mono font-bold bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded border border-slate-700">
            {driver.name_acronym || '—'}
          </span>
          <span className="text-[10px] font-mono text-slate-500">#{driver.driver_number}</span>
        </div>
      </div>
    </div>
  );
}

function TeamCard({ teamName, teamColour, drivers }) {
  const color = hexColor(teamColour);

  return (
    <div
      className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg"
      style={{ borderTopColor: color, borderTopWidth: '3px' }}
    >
      <div className="px-4 py-3 flex items-center gap-3 border-b border-slate-800 bg-slate-950/40">
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
        <h3 className="text-sm font-extrabold text-white uppercase tracking-wide truncate">{teamName}</h3>
      </div>
      <div className="p-3 space-y-2">
        {drivers.map((d) => (
          <DriverCard key={d.driver_number} driver={d} />
        ))}
      </div>
    </div>
  );
}

const RosterSkeleton = () => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
    {[...Array(4)].map((_, i) => (
      <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-4 animate-pulse space-y-3">
        <div className="h-4 w-1/3 bg-slate-800 rounded" />
        <div className="h-16 bg-slate-950/60 rounded-lg" />
        <div className="h-16 bg-slate-950/60 rounded-lg" />
      </div>
    ))}
  </div>
);

export default function RostersView() {
  const [state, setState] = useState({
    loading: true,
    error: null,
    drivers: [],
    sourceLabel: null,
    sourceDate: null,
  });
  const [teamOrder, setTeamOrder] = useState({});

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const driversData = await apiService.getDrivers(ROSTER_SESSION_KEY);
        if (cancelled) return;

        // De-dupe by driver_number in case the session data has repeated entries.
        const seen = new Map();
        driversData.forEach((d) => {
          if (!seen.has(d.driver_number)) seen.set(d.driver_number, d);
        });

        setState({
          loading: false,
          error: null,
          drivers: Array.from(seen.values()),
          sourceLabel: null,
          sourceDate: null,
        });

        apiService
          .getSessions(2026)
          .then((sessions) => {
            if (cancelled) return;
            const match = sessions?.find((s) => s.session_key === ROSTER_SESSION_KEY);
            if (match) {
              setState((prev) => ({
                ...prev,
                sourceLabel: match.session_name || `Session ${ROSTER_SESSION_KEY}`,
                sourceDate: match.date_start || null,
              }));
            } else {
              setState((prev) => ({ ...prev, sourceLabel: `Session ${ROSTER_SESSION_KEY}` }));
            }
          })
          .catch(() => {
            if (cancelled) return;
            setState((prev) => ({ ...prev, sourceLabel: `Session ${ROSTER_SESSION_KEY}` }));
          });

        apiService
          .getStandings()
          .then((standings) => {
            if (cancelled) return;
            const order = {};
            (standings.constructors || []).forEach((c, idx) => {
              order[normalizeTeamName(c.teamName)] = idx;
            });
            setTeamOrder(order);
          })
          .catch(() => {});
      } catch (err) {
        if (cancelled) return;
        setState({ loading: false, error: err.message, drivers: [], sourceLabel: null, sourceDate: null });
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const teams = useMemo(() => {
    const grouped = state.drivers.reduce((acc, d) => {
      const key = d.team_name || 'Unknown Team';
      if (!acc[key]) acc[key] = { teamName: key, teamColour: d.team_colour, drivers: [] };
      acc[key].drivers.push(d);
      return acc;
    }, {});

    return Object.values(grouped)
      .map((team) => ({
        ...team,
        drivers: team.drivers.sort((a, b) => a.driver_number - b.driver_number),
      }))
      .sort((a, b) => {
        const orderA = teamOrder[normalizeTeamName(a.teamName)];
        const orderB = teamOrder[normalizeTeamName(b.teamName)];
        if (orderA !== undefined && orderB !== undefined) return orderA - orderB;
        if (orderA !== undefined) return -1;
        if (orderB !== undefined) return 1;
        return a.teamName.localeCompare(b.teamName);
      });
  }, [state.drivers, teamOrder]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-slate-400 mb-4">
        <Users size={18} />
        <h2 className="text-sm font-bold uppercase tracking-widest">2026 Team Rosters</h2>
      </div>

      {state.loading && <RosterSkeleton />}

      {!state.loading && state.error && (
        <div className="text-center py-10 text-red-400 text-sm font-mono">Error: {state.error}</div>
      )}

      {!state.loading && !state.error && teams.length === 0 && (
        <div className="text-center py-16 text-slate-600 text-xs font-mono uppercase tracking-widest">
          No roster data available for 2026 yet.
        </div>
      )}

      {!state.loading && !state.error && teams.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {teams.map((team) => (
            <TeamCard
              key={team.teamName}
              teamName={team.teamName}
              teamColour={team.teamColour}
              drivers={team.drivers}
            />
          ))}
        </div>
      )}
    </div>
  );
}