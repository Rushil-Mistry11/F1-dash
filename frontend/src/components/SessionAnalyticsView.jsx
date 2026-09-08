import React, { useState, useEffect } from 'react';
import axios from 'axios';

/**
 * SessionAnalysisView
 * -----------------------------------------------------------------------
 * F1 2026 Analytical Dashboard — modular, lazy-loaded session viewer.
 *
 * Design goal: NEVER fetch anything until the user actively asks for it.
 * Each sub-tab owns its own fetch effect, gated on (a) being the active
 * tab and (b) not already holding fresh data for the current sessionKey.
 * This keeps OpenF1 request volume low and avoids HTTP 429s.
 *
 * Props:
 *   sessionKey (number|string) — the OpenF1 session_key to analyze.
 * -----------------------------------------------------------------------
 */

const OPENF1_BASE = 'https://api.openf1.org/v1';

/* -------------------------------------------------------------------- */
/* Networking                                                            */
/* -------------------------------------------------------------------- */

async function fetchWithRetry(url, params = {}, retries = 3, backoff = 1000) {
  try {
    const response = await axios.get(url, { params });
    return response.data;
  } catch (error) {
    const status = error.response?.status;

    if (status === 429 && retries > 0) {
      const retryAfterHeader = error.response?.headers?.['retry-after'];
      const waitTime = retryAfterHeader ? parseInt(retryAfterHeader, 10) * 1000 : backoff;
      console.warn(`Rate limited (429) on ${url}. Retrying in ${waitTime}ms... (${retries} left)`);
      await new Promise((resolve) => setTimeout(resolve, waitTime));
      return fetchWithRetry(url, params, retries - 1, backoff * 2);
    }

    if (!error.response && retries > 0) {
      // Network-level failure (timeout, DNS, offline) — retry with backoff.
      await new Promise((resolve) => setTimeout(resolve, backoff));
      return fetchWithRetry(url, params, retries - 1, backoff * 2);
    }

    throw new Error(
      error.response ? `API Error: ${error.response.status} ${error.response.statusText}` : error.message
    );
  }
}

/* -------------------------------------------------------------------- */
/* Formatting helpers                                                    */
/* -------------------------------------------------------------------- */

const formatLapTime = (seconds) => {
  if (seconds === null || seconds === undefined || isNaN(seconds)) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(3);
  return `${mins}:${secs.padStart(6, '0')}`;
};

const formatGap = (gap) => {
  if (gap === null || gap === undefined || gap === '') return '—';
  if (typeof gap === 'string') return gap;
  if (isNaN(gap)) return '—';
  const num = Number(gap);
  if (Math.abs(num) < 0.0005) return 'LEADER';
  return `+${num.toFixed(3)}s`;
};

const SEGMENT_COLOR_MAP = {
  2048: 'bg-amber-400',
  2049: 'bg-emerald-500',
  2051: 'bg-purple-500',
  2052: 'bg-purple-500',
  2064: 'bg-zinc-600',
};

const getSegmentColor = (code) => {
  if (code === null || code === undefined || code === 0) return 'bg-zinc-800';
  return SEGMENT_COLOR_MAP[code] || 'bg-zinc-800';
};

const compoundColor = (compound) => {
  switch ((compound || '').toUpperCase()) {
    case 'SOFT':
      return 'bg-red-600';
    case 'MEDIUM':
      return 'bg-yellow-400';
    case 'HARD':
      return 'bg-slate-200';
    case 'INTERMEDIATE':
      return 'bg-emerald-500';
    case 'WET':
      return 'bg-blue-600';
    default:
      return 'bg-zinc-600';
  }
};

/* -------------------------------------------------------------------- */
/* Small shared UI atoms                                                 */
/* -------------------------------------------------------------------- */

function LoadingIndicator({ text }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-slate-500">
      <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
      <span className="text-xs font-mono uppercase tracking-widest">{text}</span>
    </div>
  );
}

function ErrorBox({ message }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-2">
      <span className="text-xs font-mono uppercase tracking-widest text-red-400">Request Failed</span>
      <span className="text-[11px] text-red-400/70 font-mono">{message}</span>
    </div>
  );
}

function EmptyBox({ text }) {
  return (
    <div className="flex items-center justify-center py-16 text-slate-600 text-xs font-mono uppercase tracking-widest">
      {text}
    </div>
  );
}

/* -------------------------------------------------------------------- */
/* TAB 1: Leaderboard                                                    */
/* -------------------------------------------------------------------- */

function LeaderboardTab({ state }) {
  if (state.loading) return <LoadingIndicator text="Fetching session results..." />;
  if (state.error) return <ErrorBox message={state.error} />;
  if (!state.loaded || state.data.length === 0) {
    return <EmptyBox text="No leaderboard data available for this session." />;
  }

  const hasQualiSegments = state.data.some((row) => Array.isArray(row.duration) && row.duration.length > 1);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse font-sans text-sm">
        <thead className="text-slate-500 text-[10px] uppercase tracking-widest border-b border-slate-800">
          <tr>
            <th className="px-4 py-3 font-bold">Pos</th>
            <th className="px-4 py-3 font-bold">Driver</th>
            <th className="px-4 py-3 font-bold text-center">Laps</th>
            {hasQualiSegments ? (
              <>
                <th className="px-4 py-3 font-bold text-right">Q1</th>
                <th className="px-4 py-3 font-bold text-right">Q2</th>
                <th className="px-4 py-3 font-bold text-right">Q3</th>
              </>
            ) : (
              <th className="px-4 py-3 font-bold text-right">Best Time</th>
            )}
            <th className="px-4 py-3 font-bold text-right">Gap</th>
          </tr>
        </thead>
        <tbody>
          {state.data.map((row, idx) => {
            const durations = Array.isArray(row.duration) ? row.duration : [];
            const [q1, q2, q3] = durations;
            const isDnf = row.dnf || row.dns || row.dsq;

            return (
              <tr
                key={row.driver_number ?? idx}
                className={`border-b border-slate-900 hover:bg-slate-900/40 transition-colors ${
                  isDnf ? 'opacity-50' : ''
                }`}
              >
                <td className="px-4 py-3 font-bold text-slate-400">{row.position ?? '—'}</td>
                <td className="px-4 py-3 font-bold text-white">#{row.driver_number}</td>
                <td className="px-4 py-3 text-center font-mono text-slate-300">{row.number_of_laps ?? '—'}</td>
                {hasQualiSegments ? (
                  <>
                    <td className="px-4 py-3 text-right font-mono text-slate-300">{formatLapTime(q1)}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-300">{formatLapTime(q2)}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-300">{formatLapTime(q3)}</td>
                  </>
                ) : (
                  <td className="px-4 py-3 text-right font-mono text-slate-300">{formatLapTime(q1)}</td>
                )}
                <td className="px-4 py-3 text-right font-mono text-slate-400">{formatGap(row.gap_to_leader)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------------------- */
/* TAB 2: Driver Lap Breakdown                                           */
/* -------------------------------------------------------------------- */

function SectorCell({ time, segments }) {
  return (
    <td className="px-3 py-3 align-top">
      <div className="font-mono text-slate-300">{formatLapTime(time)}</div>
      <div className="flex gap-0.5 mt-1.5">
        {Array.isArray(segments) && segments.length > 0 ? (
          segments.map((code, i) => (
            <span key={i} className={`h-1.5 w-3 rounded-sm ${getSegmentColor(code)}`} />
          ))
        ) : (
          <span className="h-1.5 w-3 rounded-sm bg-zinc-800" />
        )}
      </div>
    </td>
  );
}

function LapBreakdownTab({ driversState, selectedDriver, onSelectDriver, lapsState }) {
  if (driversState.loading) return <LoadingIndicator text="Fetching driver roster..." />;
  if (driversState.error) return <ErrorBox message={driversState.error} />;
  if (!driversState.loaded || driversState.data.length === 0) {
    return <EmptyBox text="No driver data available for this session." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Driver</label>
        <select
          value={selectedDriver ?? ''}
          onChange={(e) => onSelectDriver(Number(e.target.value))}
          className="bg-slate-900 border border-slate-800 rounded-lg text-sm font-bold py-2 px-3 outline-none cursor-pointer hover:border-red-500/50 transition-colors text-slate-100"
        >
          {driversState.data.map((d) => (
            <option key={d.driver_number} value={d.driver_number} className="bg-slate-900">
              #{d.driver_number} - {d.name_acronym} ({d.team_name})
            </option>
          ))}
        </select>
      </div>

      {lapsState.loading && <LoadingIndicator text="Fetching lap telemetry..." />}
      {lapsState.error && <ErrorBox message={lapsState.error} />}
      {!lapsState.loading && !lapsState.error && lapsState.loaded && lapsState.data.length === 0 && (
        <EmptyBox text="No lap data available for this driver." />
      )}
      {!lapsState.loading && !lapsState.error && lapsState.data.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-sans text-xs">
            <thead className="text-slate-500 text-[10px] uppercase tracking-widest border-b border-slate-800">
              <tr>
                <th className="px-3 py-3 font-bold">Lap</th>
                <th className="px-3 py-3 font-bold text-right">Lap Time</th>
                <th className="px-3 py-3 font-bold">Sector 1</th>
                <th className="px-3 py-3 font-bold">Sector 2</th>
                <th className="px-3 py-3 font-bold">Sector 3</th>
                <th className="px-3 py-3 font-bold text-right">Speed Trap</th>
                <th className="px-3 py-3 font-bold text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {lapsState.data.map((lap) => {
                const rowShade = lap.isPitInLap
                  ? 'bg-red-950/20'
                  : lap.is_pit_out_lap
                  ? 'bg-amber-950/20'
                  : '';
                return (
                  <tr
                    key={lap.lap_number}
                    className={`border-b border-slate-900 hover:bg-slate-900/40 transition-colors ${rowShade}`}
                  >
                    <td className="px-3 py-3 font-bold text-slate-300 align-top">{lap.lap_number}</td>
                    <td className="px-3 py-3 text-right font-mono text-white font-semibold align-top">
                      {formatLapTime(lap.lap_duration)}
                    </td>
                    <SectorCell time={lap.duration_sector_1} segments={lap.segments_sector_1} />
                    <SectorCell time={lap.duration_sector_2} segments={lap.segments_sector_2} />
                    <SectorCell time={lap.duration_sector_3} segments={lap.segments_sector_3} />
                    <td className="px-3 py-3 text-right font-mono text-slate-300 align-top">
                      {lap.st_speed !== null && lap.st_speed !== undefined ? `${lap.st_speed} km/h` : '—'}
                    </td>
                    <td className="px-3 py-3 text-center align-top">
                      {lap.isPitInLap && (
                        <span className="inline-block px-2 py-0.5 rounded text-[9px] font-bold bg-red-600/20 text-red-400 border border-red-600/30">
                          PIT IN
                        </span>
                      )}
                      {lap.is_pit_out_lap && (
                        <span className="inline-block px-2 py-0.5 rounded text-[9px] font-bold bg-amber-600/20 text-amber-400 border border-amber-600/30 ml-1">
                          PIT OUT
                        </span>
                      )}
                      {!lap.isPitInLap && !lap.is_pit_out_lap && <span className="text-slate-700">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------- */
/* TAB 3: Tyre Stints                                                    */
/* -------------------------------------------------------------------- */

function StintsTab({ state }) {
  if (state.loading) return <LoadingIndicator text="Fetching tyre stint data..." />;
  if (state.error) return <ErrorBox message={state.error} />;
  if (!state.loaded || state.data.length === 0) {
    return <EmptyBox text="No stint data available for this session." />;
  }

  const sorted = [...state.data].sort(
    (a, b) => a.driver_number - b.driver_number || a.stint_number - b.stint_number
  );
  const maxLap = Math.max(...sorted.map((s) => s.lap_end ?? 0), 1);

  const byDriver = sorted.reduce((acc, s) => {
    acc[s.driver_number] = acc[s.driver_number] || [];
    acc[s.driver_number].push(s);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      {Object.entries(byDriver).map(([driverNumber, stints]) => (
        <div key={driverNumber} className="bg-slate-900/40 border border-slate-800 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-bold text-white">Driver #{driverNumber}</span>
            <span className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
              {stints.length} stint{stints.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="relative h-6 w-full bg-slate-950 rounded overflow-hidden flex">
            {stints.map((s, idx) => {
              const startLap = s.lap_start ?? 0;
              const endLap = s.lap_end ?? startLap;
              const widthPct = ((endLap - startLap + 1) / maxLap) * 100;
              return (
                <div
                  key={idx}
                  className={`h-full flex items-center justify-center text-[9px] font-black text-black/80 ${compoundColor(
                    s.compound
                  )}`}
                  style={{ width: `${Math.max(widthPct, 4)}%` }}
                  title={`${s.compound} | Laps ${startLap}-${endLap} | Tyre age at start: ${
                    s.tyre_age_at_start ?? 'N/A'
                  }`}
                >
                  {s.compound?.charAt(0) ?? '?'}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[10px] text-slate-500 font-mono">
            {stints.map((s, idx) => (
              <span key={idx}>
                Stint {s.stint_number}: L{s.lap_start}–{s.lap_end} · {s.compound}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------- */
/* Root component                                                        */
/* -------------------------------------------------------------------- */

const TABS = [
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'laps', label: 'Driver Lap Breakdown' },
  { id: 'stints', label: 'Tyre Stints' },
];

export default function SessionAnalysisView({ sessionKey }) {
  const [activeTab, setActiveTab] = useState('leaderboard');

  const [leaderboardState, setLeaderboardState] = useState({
    sessionKey: null,
    data: [],
    loading: false,
    error: null,
    loaded: false,
  });

  const [driversState, setDriversState] = useState({
    sessionKey: null,
    data: [],
    loading: false,
    error: null,
    loaded: false,
  });

  const [selectedDriver, setSelectedDriver] = useState(null);
  const [lapsCache, setLapsCache] = useState({}); // key: `${sessionKey}:${driverNumber}`

  const [stintsState, setStintsState] = useState({
    sessionKey: null,
    data: [],
    loading: false,
    error: null,
    loaded: false,
  });

  // A new session invalidates the currently selected driver so Tab 2
  // re-derives a fresh default (44, else first) once its driver list loads.
  useEffect(() => {
    setSelectedDriver(null);
  }, [sessionKey]);

  // --- TAB 1: Leaderboard ------------------------------------------------
  useEffect(() => {
    if (activeTab !== 'leaderboard' || !sessionKey) return;
    if (leaderboardState.sessionKey === sessionKey && leaderboardState.loaded) return;

    let cancelled = false;
    setLeaderboardState((prev) => ({ ...prev, loading: true, error: null }));

    fetchWithRetry(`${OPENF1_BASE}/session_result`, { session_key: sessionKey })
      .then((data) => {
        if (cancelled) return;
        const sorted = [...data].sort((a, b) => (a.position ?? 999) - (b.position ?? 999));
        setLeaderboardState({ sessionKey, data: sorted, loading: false, error: null, loaded: true });
      })
      .catch((err) => {
        if (cancelled) return;
        setLeaderboardState({ sessionKey, data: [], loading: false, error: err.message, loaded: false });
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, sessionKey]);

  // --- TAB 2 / Step A: Drivers -------------------------------------------
  useEffect(() => {
    if (activeTab !== 'laps' || !sessionKey) return;
    if (driversState.sessionKey === sessionKey && driversState.loaded) return;

    let cancelled = false;
    setDriversState((prev) => ({ ...prev, loading: true, error: null }));

    fetchWithRetry(`${OPENF1_BASE}/drivers`, { session_key: sessionKey })
      .then((data) => {
        if (cancelled) return;
        setDriversState({ sessionKey, data, loading: false, error: null, loaded: true });
        if (data.length > 0) {
          const defaultDriver = data.find((d) => d.driver_number === 44) || data[0];
          setSelectedDriver((prev) => (prev !== null ? prev : defaultDriver.driver_number));
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setDriversState({ sessionKey, data: [], loading: false, error: err.message, loaded: false });
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, sessionKey]);

  // --- TAB 2 / Step B: Laps for selected driver ---------------------------
  useEffect(() => {
    if (activeTab !== 'laps' || !sessionKey || !selectedDriver) return;
    const cacheKey = `${sessionKey}:${selectedDriver}`;
    const cached = lapsCache[cacheKey];
    if (cached && cached.loaded) return;

    let cancelled = false;
    setLapsCache((prev) => ({
      ...prev,
      [cacheKey]: { ...(prev[cacheKey] || { data: [] }), loading: true, error: null },
    }));

    fetchWithRetry(`${OPENF1_BASE}/laps`, { session_key: sessionKey, driver_number: selectedDriver })
      .then((data) => {
        if (cancelled) return;
        const sorted = [...data].sort((a, b) => a.lap_number - b.lap_number);
        const withPitFlags = sorted.map((lap, idx) => ({
          ...lap,
          isPitInLap: sorted[idx + 1]?.is_pit_out_lap === true,
        }));
        setLapsCache((prev) => ({
          ...prev,
          [cacheKey]: { data: withPitFlags, loading: false, error: null, loaded: true },
        }));
      })
      .catch((err) => {
        if (cancelled) return;
        setLapsCache((prev) => ({
          ...prev,
          [cacheKey]: { data: [], loading: false, error: err.message, loaded: false },
        }));
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, sessionKey, selectedDriver]);

  // --- TAB 3: Stints -------------------------------------------------------
  useEffect(() => {
    if (activeTab !== 'stints' || !sessionKey) return;
    if (stintsState.sessionKey === sessionKey && stintsState.loaded) return;

    let cancelled = false;
    setStintsState((prev) => ({ ...prev, loading: true, error: null }));

    fetchWithRetry(`${OPENF1_BASE}/stints`, { session_key: sessionKey })
      .then((data) => {
        if (cancelled) return;
        setStintsState({ sessionKey, data, loading: false, error: null, loaded: true });
      })
      .catch((err) => {
        if (cancelled) return;
        setStintsState({ sessionKey, data: [], loading: false, error: err.message, loaded: false });
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, sessionKey]);

  const currentLapsKey = `${sessionKey}:${selectedDriver}`;
  const currentLapsState = lapsCache[currentLapsKey] || { data: [], loading: false, error: null, loaded: false };

  if (!sessionKey) {
    return (
      <div className="flex flex-col items-center justify-center py-24 bg-slate-950 rounded-xl border border-slate-800 text-slate-600">
        <p className="font-mono text-xs uppercase tracking-widest">No session selected</p>
      </div>
    );
  }

  return (
    <div className="w-full bg-slate-950 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
      {/* Sub-tab navigation */}
      <div className="flex border-b border-slate-800 bg-slate-900/60 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-3 text-xs font-bold uppercase tracking-widest transition-colors border-b-2 whitespace-nowrap ${
              activeTab === tab.id
                ? 'text-white border-red-600 bg-slate-950'
                : 'text-slate-500 border-transparent hover:text-slate-300 hover:bg-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="p-6">
        {activeTab === 'leaderboard' && <LeaderboardTab state={leaderboardState} />}
        {activeTab === 'laps' && (
          <LapBreakdownTab
            driversState={driversState}
            selectedDriver={selectedDriver}
            onSelectDriver={setSelectedDriver}
            lapsState={currentLapsState}
          />
        )}
        {activeTab === 'stints' && <StintsTab state={stintsState} />}
      </div>
    </div>
  );
}