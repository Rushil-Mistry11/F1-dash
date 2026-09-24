import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import LapComparisonTab from './LapComparisonTab';

const OPENF1_BASE = 'https://api.openf1.org/v1';

/* -------------------------------------------------------------------- */
/* Request Queue & Network Manager                                     */
/* -------------------------------------------------------------------- */

// FIFO Queue mechanism to throttle requests sequentially
class RequestQueue {
  constructor(delayMs = 400) {
    this.queue = [];
    this.isProcessing = false;
    this.delayMs = delayMs;
  }

  enqueue(requestFn) {
    return new Promise((resolve, reject) => {
      this.queue.push({ requestFn, resolve, reject });
      this.processNext();
    });
  }

  async processNext() {
    if (this.isProcessing || this.queue.length === 0) return;

    this.isProcessing = true;
    const { requestFn, resolve, reject } = this.queue.shift();

    try {
      const result = await requestFn();
      resolve(result);
    } catch (error) {
      reject(error);
    } finally {
      // Pause before executing the next queued request to respect rate limits
      setTimeout(() => {
        this.isProcessing = false;
        this.processNext();
      }, this.delayMs);
    }
  }
}

const apiQueue = new RequestQueue(400);

async function fetchWithRetry(url, params = {}, retries = 3, backoff = 1200, cancelToken = null) {
  return apiQueue.enqueue(async () => {
    const executeRequest = async (currentRetries, currentBackoff) => {
      try {
        const response = await axios.get(url, { params, cancelToken });
        return response.data;
      } catch (error) {
        if (axios.isCancel(error)) {
          throw error;
        }

        const status = error.response?.status;

        if (status === 429 && currentRetries > 0) {
          const retryAfterHeader = error.response?.headers?.['retry-after'];
          const waitTime = retryAfterHeader ? parseInt(retryAfterHeader, 10) * 1000 : currentBackoff;

          console.warn(`Rate limited (429) on ${url}. Retrying in ${waitTime}ms... (${currentRetries} left)`);
          await new Promise((resolve) => setTimeout(resolve, waitTime));

          return executeRequest(currentRetries - 1, currentBackoff * 2);
        }

        throw error;
      }
    };

    return executeRequest(retries, backoff);
  });
}

/* -------------------------------------------------------------------- */
/* Formatting Helpers                                                   */
/* -------------------------------------------------------------------- */

const formatLapTime = (seconds) => {
  if (seconds === null || seconds === undefined || isNaN(seconds)) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(3);
  return `${mins}:${secs.padStart(6, '0')}`;
};

const formatDuration = (seconds) => {
  if (seconds === null || seconds === undefined || isNaN(seconds)) return '—';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = (seconds % 60).toFixed(3);

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.padStart(6, '0')}`;
  }
  return `${mins}:${secs.padStart(6, '0')}`;
};

const formatGap = (gap) => {
  if (gap === null || gap === undefined || gap === '') return '—';
  if (typeof gap === 'string') return gap;

  if (Array.isArray(gap)) {
    const validGaps = gap.filter((g) => g !== null && g !== undefined && !isNaN(g));
    gap = validGaps.length > 0 ? validGaps[validGaps.length - 1] : null;
  }

  if (gap === null || isNaN(gap)) return '—';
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
      return 'bg-red-600 text-white';
    case 'MEDIUM':
      return 'bg-yellow-400 text-black';
    case 'HARD':
      return 'bg-slate-200 text-black';
    case 'INTERMEDIATE':
      return 'bg-emerald-500 text-black';
    case 'WET':
      return 'bg-blue-600 text-white';
    default:
      return 'bg-zinc-700 text-slate-300';
  }
};

const getTeamColorStyle = (teamHex) => {
  if (!teamHex) return { backgroundColor: '#334155', color: '#ffffff' };
  const hex = teamHex.startsWith('#') ? teamHex : `#${teamHex}`;

  const cleanHex = hex.replace('#', '');
  const r = parseInt(cleanHex.substring(0, 2), 16) || 0;
  const g = parseInt(cleanHex.substring(2, 4), 16) || 0;
  const b = parseInt(cleanHex.substring(4, 6), 16) || 0;
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;

  return {
    backgroundColor: hex,
    color: brightness > 140 ? '#000000' : '#ffffff',
  };
};

/* -------------------------------------------------------------------- */
/* Leaderboard Calculations                                            */
/* -------------------------------------------------------------------- */

function getBestSegment(row) {
  const durations = Array.isArray(row.duration) ? row.duration : [];
  for (let i = durations.length - 1; i >= 0; i--) {
    const t = durations[i];
    if (t !== null && t !== undefined && !isNaN(t)) {
      return { time: t, segmentIndex: i };
    }
  }
  return { time: null, segmentIndex: -1 };
}

function withComputedGaps(rows, hasQualiSegments) {
  return rows.map((row) => {
    let rawGap = row.gap_to_leader;

    if (Array.isArray(rawGap)) {
      const validGaps = rawGap.filter((g) => g !== null && g !== undefined && !isNaN(g));
      rawGap = validGaps.length > 0 ? validGaps[validGaps.length - 1] : null;
    }

    if (rawGap !== null && rawGap !== undefined && rawGap !== '') {
      return { ...row, displayGap: rawGap };
    }

    if (!hasQualiSegments) {
      return { ...row, displayGap: null };
    }

    const { time, segmentIndex } = getBestSegment(row);
    if (time === null || segmentIndex === -1) {
      return { ...row, displayGap: null };
    }

    const segmentTimes = rows
      .map((r) => (Array.isArray(r.duration) ? r.duration[segmentIndex] : null))
      .filter((t) => t !== null && t !== undefined && !isNaN(t));

    if (segmentTimes.length === 0) {
      return { ...row, displayGap: null };
    }

    const fastest = Math.min(...segmentTimes);
    return { ...row, displayGap: time - fastest };
  });
}

/* -------------------------------------------------------------------- */
/* UI Elements                                                          */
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
/* Tabs Component Implementation                                       */
/* -------------------------------------------------------------------- */

function LeaderboardTab({ state, sessionType, driversMap }) {
  const isRaceSession = useMemo(() => {
    return (sessionType || '').toLowerCase() === 'race';
  }, [sessionType]);

  const hasQualiSegments = useMemo(
    () => state.data.some((row) => Array.isArray(row.duration) && row.duration.length > 1),
    [state.data]
  );

  const rows = useMemo(
    () => withComputedGaps(state.data, hasQualiSegments),
    [state.data, hasQualiSegments]
  );

  if (state.loading) return <LoadingIndicator text="Fetching session results..." />;
  if (state.error) return <ErrorBox message={state.error} />;
  if (!state.loaded || state.data.length === 0) {
    return <EmptyBox text="No leaderboard data available for this session." />;
  }

  const getStatusBadge = (row) => {
    if (row.dnf) return <span className="text-red-400 font-bold">DNF</span>;
    if (row.dns) return <span className="text-amber-400 font-bold">DNS</span>;
    if (row.dsq) return <span className="text-purple-400 font-bold">DSQ</span>;
    return <span className="text-emerald-400 font-semibold">FINISHED</span>;
  };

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
            ) : isRaceSession ? (
              <th className="px-4 py-3 font-bold text-right">Total Duration</th>
            ) : (
              <th className="px-4 py-3 font-bold text-right">Best Time</th>
            )}
            <th className="px-4 py-3 font-bold text-right">Gap</th>
            <th className="px-4 py-3 font-bold text-center">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const durations = Array.isArray(row.duration) ? row.duration : [];
            const [q1, q2, q3] = durations;
            const isDnf = row.dnf || row.dns || row.dsq;

            const driverInfo = driversMap[row.driver_number] || {};
            const acronym = driverInfo.name_acronym || `#${row.driver_number}`;
            const teamStyle = getTeamColorStyle(driverInfo.team_colour);

            return (
              <tr
                key={row.driver_number ?? idx}
                className={`border-b border-slate-900 hover:bg-slate-900/40 transition-colors ${isDnf ? 'opacity-60' : ''
                  }`}
              >
                <td className="px-4 py-3 font-bold text-slate-400">{row.position ?? '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span
                      className="px-2 py-0.5 rounded text-xs font-black tracking-wide uppercase shadow-sm"
                      style={teamStyle}
                    >
                      {acronym}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">#{row.driver_number}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-center font-mono text-slate-300">{row.number_of_laps ?? '—'}</td>
                {hasQualiSegments ? (
                  <>
                    <td className="px-4 py-3 text-right font-mono text-slate-300">{formatLapTime(q1)}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-300">{formatLapTime(q2)}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-300">{formatLapTime(q3)}</td>
                  </>
                ) : isRaceSession ? (
                  <td className="px-4 py-3 text-right font-mono text-slate-300">
                    {formatDuration(row.duration)}
                  </td>
                ) : (
                  <td className="px-4 py-3 text-right font-mono text-slate-300">
                    {formatLapTime(row.duration)}
                  </td>
                )}
                <td className="px-4 py-3 text-right font-mono text-slate-400">{formatGap(row.displayGap)}</td>
                <td className="px-4 py-3 text-center text-xs font-mono uppercase">
                  {getStatusBadge(row)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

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

function StintsTab({ state, driversMap }) {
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
      {Object.entries(byDriver).map(([driverNumber, stints]) => {
        const driverInfo = driversMap[driverNumber] || {};
        const acronym = driverInfo.name_acronym || `#${driverNumber}`;
        const teamStyle = getTeamColorStyle(driverInfo.team_colour);

        return (
          <div key={driverNumber} className="bg-slate-900/40 border border-slate-800 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-xs font-black uppercase shadow-sm" style={teamStyle}>
                  {acronym}
                </span>
                <span className="text-sm font-bold text-white">#{driverNumber}</span>
              </div>
              <span className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                {stints.length} stint{stints.length > 1 ? 's' : ''}
              </span>
            </div>

            <div className="relative h-10 w-full bg-slate-950 rounded-lg overflow-hidden flex gap-0.5 p-0.5">
              {stints.map((s, idx) => {
                const startLap = s.lap_start ?? 0;
                const endLap = s.lap_end ?? startLap;
                const stintLaps = Math.max(endLap - startLap + 1, 1);
                const widthPct = (stintLaps / maxLap) * 100;
                const isNew = s.tyre_age_at_start === 0;
                const compoundName = s.compound ? s.compound.toUpperCase() : 'UNKNOWN';

                return (
                  <div
                    key={idx}
                    className={`h-full flex flex-col items-center justify-center rounded transition-all ${compoundColor(
                      s.compound
                    )}`}
                    style={{ width: `${Math.max(widthPct, 6)}%` }}
                    title={`${compoundName} (${isNew ? 'NEW' : 'USED'}) | Laps ${startLap}-${endLap} (${stintLaps} laps)`}
                  >
                    <span className="text-xs font-black leading-tight">{stintLaps}</span>
                    <span className="text-[8px] font-extrabold uppercase px-1 rounded bg-black/30 backdrop-blur-[1px]">
                      {isNew ? 'NEW' : 'USED'}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[10px] text-slate-500 font-mono">
              {stints.map((s, idx) => {
                const isNew = s.tyre_age_at_start === 0;
                const compoundName = s.compound ? s.compound.toUpperCase() : 'UNKNOWN';
                return (
                  <span key={idx}>
                    Stint {s.stint_number}: L{s.lap_start}–{s.lap_end} · {compoundName}{' '}
                    <span className={isNew ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                      ({isNew ? 'NEW' : 'USED'})
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------- */
/* Root Component                                                       */
/* -------------------------------------------------------------------- */

const TABS = [
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'laps', label: 'Driver Lap Breakdown' },
  { id: 'stints', label: 'Tyre Stints' },
  { id: 'comparison', label: 'Lap Comparison' },
];

export default function SessionAnalysisView({ sessionKey, sessionType }) {
  const [activeTab, setActiveTab] = useState('leaderboard');
  const [fetchedSessionType, setFetchedSessionType] = useState(sessionType || null);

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
  const [lapsCache, setLapsCache] = useState({});

  const [stintsState, setStintsState] = useState({
    sessionKey: null,
    data: [],
    loading: false,
    error: null,
    loaded: false,
  });

  useEffect(() => {
    setSelectedDriver(null);
    setFetchedSessionType(sessionType || null);
  }, [sessionKey, sessionType]);

  // Global driver fetch with Axios CancelToken
  useEffect(() => {
    if (!sessionKey) return;
    if (driversState.sessionKey === sessionKey && driversState.loaded) return;

    const cancelSource = axios.CancelToken.source();
    setDriversState((prev) => ({ ...prev, loading: true, error: null }));

    fetchWithRetry(`${OPENF1_BASE}/drivers`, { session_key: sessionKey }, 3, 1000, cancelSource.token)
      .then((data) => {
        setDriversState({ sessionKey, data, loading: false, error: null, loaded: true });
        if (data.length > 0) {
          const defaultDriver = data.find((d) => d.driver_number === 44) || data[0];
          setSelectedDriver((prev) => (prev !== null ? prev : defaultDriver.driver_number));
        }
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          setDriversState({ sessionKey, data: [], loading: false, error: err.message, loaded: false });
        }
      });

    return () => {
      cancelSource.cancel('Session key changed');
    };
  }, [sessionKey]);

  const driversMap = useMemo(() => {
    return (driversState.data || []).reduce((acc, d) => {
      acc[d.driver_number] = d;
      return acc;
    }, {});
  }, [driversState.data]);

  const driversWithPositionsState = useMemo(() => {
    if (!leaderboardState.loaded || leaderboardState.data.length === 0) {
      return driversState;
    }

    const mergedData = leaderboardState.data
      .map((lb) => {
        const info = driversMap[lb.driver_number] || {};
        return {
          ...info,
          driver_number: lb.driver_number,
          position: lb.position ?? 999,
          name_acronym: info.name_acronym || `#${lb.driver_number}`,
          team_colour: info.team_colour || '3b82f6',
        };
      })
      .sort((a, b) => a.position - b.position);

    return {
      sessionKey,
      data: mergedData,
      loading: leaderboardState.loading || driversState.loading,
      error: leaderboardState.error || driversState.error,
      loaded: leaderboardState.loaded && driversState.loaded,
    };
  }, [leaderboardState, driversState, driversMap, sessionKey]);

  // Session metadata fetch if not provided
  useEffect(() => {
    if (!sessionKey || fetchedSessionType) return;

    const cancelSource = axios.CancelToken.source();
    fetchWithRetry(`${OPENF1_BASE}/sessions`, { session_key: sessionKey }, 3, 1000, cancelSource.token)
      .then((data) => {
        if (data && data.length > 0) {
          setFetchedSessionType(data[0].session_type);
        }
      })
      .catch(() => { });

    return () => {
      cancelSource.cancel('Session key changed');
    };
  }, [sessionKey, fetchedSessionType]);

  // Tab 1: Leaderboard
  useEffect(() => {
    if (activeTab !== 'leaderboard' || !sessionKey) return;
    if (leaderboardState.sessionKey === sessionKey && leaderboardState.loaded) return;

    const cancelSource = axios.CancelToken.source();
    setLeaderboardState((prev) => ({ ...prev, loading: true, error: null }));

    fetchWithRetry(`${OPENF1_BASE}/session_result`, { session_key: sessionKey }, 3, 1000, cancelSource.token)
      .then((data) => {
        const sorted = [...data].sort((a, b) => (a.position ?? 999) - (b.position ?? 999));
        setLeaderboardState({ sessionKey, data: sorted, loading: false, error: null, loaded: true });
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          setLeaderboardState({ sessionKey, data: [], loading: false, error: err.message, loaded: false });
        }
      });

    return () => {
      cancelSource.cancel('Tab switched or session key changed');
    };
  }, [activeTab, sessionKey]);

  // Tab 2: Laps
  useEffect(() => {
    if (activeTab !== 'laps' || !sessionKey || !selectedDriver) return;
    const cacheKey = `${sessionKey}:${selectedDriver}`;
    const cached = lapsCache[cacheKey];
    if (cached && cached.loaded) return;

    const cancelSource = axios.CancelToken.source();
    setLapsCache((prev) => ({
      ...prev,
      [cacheKey]: { ...(prev[cacheKey] || { data: [] }), loading: true, error: null },
    }));

    fetchWithRetry(
      `${OPENF1_BASE}/laps`,
      { session_key: sessionKey, driver_number: selectedDriver },
      3,
      1000,
      cancelSource.token
    )
      .then((data) => {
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
        if (!axios.isCancel(err)) {
          setLapsCache((prev) => ({
            ...prev,
            [cacheKey]: { data: [], loading: false, error: err.message, loaded: false },
          }));
        }
      });

    return () => {
      cancelSource.cancel('Driver or tab changed');
    };
  }, [activeTab, sessionKey, selectedDriver]);

  // Tab 3: Stints
  useEffect(() => {
    if (activeTab !== 'stints' || !sessionKey) return;
    if (stintsState.sessionKey === sessionKey && stintsState.loaded) return;

    const cancelSource = axios.CancelToken.source();
    setStintsState((prev) => ({ ...prev, loading: true, error: null }));

    fetchWithRetry(`${OPENF1_BASE}/stints`, { session_key: sessionKey }, 3, 1000, cancelSource.token)
      .then((data) => {
        setStintsState({ sessionKey, data, loading: false, error: null, loaded: true });
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          setStintsState({ sessionKey, data: [], loading: false, error: err.message, loaded: false });
        }
      });

    return () => {
      cancelSource.cancel('Tab switched or session key changed');
    };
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
      <div className="flex border-b border-slate-800 bg-slate-900/60 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-3 text-xs font-bold uppercase tracking-widest transition-colors border-b-2 whitespace-nowrap ${activeTab === tab.id
              ? 'text-white border-red-600 bg-slate-950'
              : 'text-slate-500 border-transparent hover:text-slate-300 hover:bg-slate-900'
              }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="p-6">
        {activeTab === 'leaderboard' && (
          <LeaderboardTab
            state={leaderboardState}
            sessionType={fetchedSessionType}
            driversMap={driversMap}
          />
        )}
        {activeTab === 'laps' && (
          <LapBreakdownTab
            driversState={driversState}
            selectedDriver={selectedDriver}
            onSelectDriver={setSelectedDriver}
            lapsState={currentLapsState}
          />
        )}
        {activeTab === 'stints' && (
          <StintsTab state={stintsState} driversMap={driversMap} />
        )}

        {activeTab === 'comparison' && (
          <LapComparisonTab
            sessionKey={sessionKey}
            driversState={driversState}
            driversMap={driversMap}
          />
        )}
      </div>
    </div>
  );
}