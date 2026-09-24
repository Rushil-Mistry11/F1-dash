import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine
} from 'recharts';
import { MousePointerClick } from 'lucide-react';
import { apiService } from '../services/apiService';

const MAX_COMPARE_DRIVERS = 3;

const formatLapTime = (seconds) => {
  if (seconds === null || seconds === undefined || isNaN(seconds)) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(3);
  return `${mins}:${secs.padStart(6, '0')}`;
};

export default function LapComparisonTab({ sessionKey, driversState, driversMap }) {
  const [allLapsState, setAllLapsState] = useState({
    sessionKey: null, data: [], loading: false, error: null, loaded: false,
  });
  const [selectedDrivers, setSelectedDrivers] = useState([]);
  const [hoverDistance, setHoverDistance] = useState(null);
  const [telemetryData, setTelemetryData] = useState([]);
  const [trackBounds, setTrackBounds] = useState(null);

  // Telemetry (the heavy per-driver car_data fetches) is deferred until the
  // user actually hovers the chart area — not fired automatically when the
  // tab opens or the top-3 selection is computed. requestedKeyRef tracks
  // which driver-selection we've already fetched for, so re-hovering the
  // same selection doesn't refetch, but changing drivers does.
  const [telemetryRequested, setTelemetryRequested] = useState(false);
  const [telemetryLoading, setTelemetryLoading] = useState(false);
  const [telemetryError, setTelemetryError] = useState(null);
  const requestedKeyRef = useRef(null);

  // 1. Normalize driver metadata (name/team colour) — unchanged.
  const normalizedDrivers = useMemo(() => {
    let rawList = [];
    if (Array.isArray(driversState?.data)) {
      rawList = driversState.data;
    } else if (driversState?.data && typeof driversState.data === 'object') {
      rawList = Object.values(driversState.data);
    } else if (driversMap && typeof driversMap === 'object') {
      rawList = Object.values(driversMap);
    }

    return rawList.map((d) => ({
      driver_number: d.driver_number || d.number || d.driver_id,
      name_acronym: d.name_acronym || d.acronym || d.name?.substring(0, 3).toUpperCase() || `#${d.driver_number}`,
      team_colour: d.team_colour || d.team_color || d.colour || '3b82f6',
    })).filter((d) => d.driver_number != null);
  }, [driversState, driversMap]);

  // 2. Fetch the full session's laps ONCE — a single lightweight call, used
  // purely to rank drivers by their actual fastest lap of the session
  // (rather than the previous, always-undefined "position" field).
  useEffect(() => {
    if (!sessionKey) return;
    if (allLapsState.sessionKey === sessionKey && allLapsState.loaded) return;

    let cancelled = false;
    setAllLapsState((prev) => ({ ...prev, loading: true, error: null }));

    apiService.getSessionLaps(sessionKey)
      .then((data) => {
        if (cancelled) return;
        setAllLapsState({
          sessionKey,
          data: Array.isArray(data) ? data : [],
          loading: false,
          error: null,
          loaded: true,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setAllLapsState({ sessionKey, data: [], loading: false, error: err.message, loaded: false });
      });

    return () => { cancelled = true; };
  }, [sessionKey]);

  // Each driver's genuine fastest valid lap (excludes pit-out laps and null
  // durations) from real session data.
  const fastestLapByDriver = useMemo(() => {
    const map = {};
    allLapsState.data.forEach((l) => {
      if (!l.lap_duration || l.is_pit_out_lap) return;
      const num = l.driver_number;
      if (!map[num] || l.lap_duration < map[num].lap_duration) {
        map[num] = l;
      }
    });
    return map;
  }, [allLapsState.data]);

  // Top 3 drivers by actual fastest lap time — this replaces the old
  // position-based (effectively driver-number-based) ranking.
  const topDrivers = useMemo(() => {
    return Object.entries(fastestLapByDriver)
      .map(([num, lap]) => {
        const info = normalizedDrivers.find((d) => Number(d.driver_number) === Number(num)) || {};
        return {
          driver_number: Number(num),
          name_acronym: info.name_acronym || `#${num}`,
          team_colour: info.team_colour || '3b82f6',
          fastestLap: lap.lap_duration,
        };
      })
      .sort((a, b) => a.fastestLap - b.fastestLap)
      .slice(0, MAX_COMPARE_DRIVERS);
  }, [fastestLapByDriver, normalizedDrivers]);

  // Default-select the top 3 once ranking is available. Only fires once
  // (selectedDrivers stays empty until this runs), so it won't fight with
  // manual toggles afterward.
  useEffect(() => {
    if (topDrivers.length > 0 && selectedDrivers.length === 0) {
      setSelectedDrivers(topDrivers.map((d) => d.driver_number));
    }
  }, [topDrivers]);

  // 3. Fetch the track outline (car position trace) for the first selected
  // driver — scoped to THEIR fastest lap window only.
  //
  // Previously this branched on `apiService.getDriverLocations`, a method
  // that doesn't exist on apiService — so that check was always false and
  // it silently fell through to a raw, unscoped `fetch` against
  // `/location?session_key=...&driver_number=...` with no date bounds at
  // all. That pulled every location point for the driver across the WHOLE
  // session (practice runs, out-laps, everything) instead of just the
  // fastest lap, which is what was still showing up as "whole session"
  // data. Now it waits for that driver's fastest lap to be known and uses
  // apiService.getLocationData (the same date>=/date<= range-scoped query
  // already used for telemetry) so only that one lap's points come back.
  useEffect(() => {
    if (!sessionKey || selectedDrivers.length === 0) return;

    const firstDriver = selectedDrivers[0];
    const fastestLap = fastestLapByDriver[firstDriver];
    if (!fastestLap || !fastestLap.date_start || !fastestLap.lap_duration) return;

    let isMounted = true;

    const fetchTrackLayout = async () => {
      try {
        const lapStartIso = fastestLap.date_start;
        const lapEndIso = new Date(
          new Date(lapStartIso).getTime() + fastestLap.lap_duration * 1000
        ).toISOString();

        // Scoped directly at the API: only this driver's fastest lap comes back.
        const locations = await apiService.getLocationData(sessionKey, firstDriver, lapStartIso, lapEndIso);

        if (isMounted && Array.isArray(locations) && locations.length > 0) {
          const validLocs = locations.filter((p) => p.x !== null && p.y !== null && (p.x !== 0 || p.y !== 0));

          if (validLocs.length > 0) {
            let cumDist = 0;
            const locsWithDist = validLocs.map((pt, idx, arr) => {
              if (idx > 0) {
                const dx = pt.x - arr[idx - 1].x;
                const dy = pt.y - arr[idx - 1].y;
                cumDist += Math.sqrt(dx * dx + dy * dy);
              }
              return { ...pt, trackDist: cumDist };
            });

            const xVals = locsWithDist.map((p) => p.x);
            const yVals = locsWithDist.map((p) => p.y);

            setTrackBounds({
              minX: Math.min(...xVals),
              maxX: Math.max(...xVals),
              minY: Math.min(...yVals),
              maxY: Math.max(...yVals),
              totalDist: cumDist,
              points: locsWithDist,
            });
          }
        }
      } catch (err) {
        console.warn('Track bounds fetch error:', err);
      }
    };

    fetchTrackLayout();
    return () => { isMounted = false; };
  }, [sessionKey, selectedDrivers[0], fastestLapByDriver]);

  // 4. Telemetry fetch — ONLY runs once telemetryRequested is set true by a
  // hover on the chart area.
  //
  // IMPORTANT: this now asks the API for exactly each driver's fastest-lap
  // time window (via apiService.getCarDataRange, a date>=/date<= bounded
  // car_data query) instead of pulling the driver's ENTIRE session car_data
  // and filtering it down client-side afterward. Fetching the whole session
  // meant thousands of extra points per driver (every practice run, every
  // stint) and left the charts exposed to that unfiltered data if the
  // client-side date filter ever missed — this way the API itself only
  // ever returns the single lap in question.
  useEffect(() => {
    if (!telemetryRequested || !sessionKey || selectedDrivers.length === 0) return;

    const selectionKey = `${sessionKey}:${[...selectedDrivers].sort().join(',')}`;
    if (requestedKeyRef.current === selectionKey) return;
    requestedKeyRef.current = selectionKey;

    let isMounted = true;
    setTelemetryLoading(true);
    setTelemetryError(null);

    const fetchRealTelemetry = async () => {
      try {
        const driverPromises = selectedDrivers.map(async (driverNum) => {
          const fastestLap = fastestLapByDriver[driverNum];
          if (!fastestLap || !fastestLap.date_start || !fastestLap.lap_duration) {
            return { driverNum, points: [] };
          }

          const lapStartIso = fastestLap.date_start;
          const lapEndIso = new Date(
            new Date(lapStartIso).getTime() + fastestLap.lap_duration * 1000
          ).toISOString();

          // Scoped directly at the API: only this lap's telemetry comes back.
          const lapTelemetry = await apiService.getCarDataRange(sessionKey, driverNum, lapStartIso, lapEndIso);

          if (!Array.isArray(lapTelemetry) || lapTelemetry.length === 0) {
            return { driverNum, points: [] };
          }

          // Belt-and-suspenders: keep a tight date guard too, in case the
          // range query's inclusive/exclusive edges ever return a sample
          // just outside the lap boundary.
          const lapStartMs = new Date(lapStartIso).getTime();
          const lapEndMs = new Date(lapEndIso).getTime();
          const boundedTelemetry = lapTelemetry.filter((pt) => {
            const t = new Date(pt.date).getTime();
            return t >= lapStartMs && t <= lapEndMs;
          });

          let accumulatedDistance = 0;
          const pointsWithDistance = boundedTelemetry.map((pt, idx, arr) => {
            if (idx > 0) {
              const dt = (new Date(pt.date).getTime() - new Date(arr[idx - 1].date).getTime()) / 1000;
              const speedMs = (pt.speed || 0) / 3.6;
              if (dt > 0 && dt < 2) {
                accumulatedDistance += speedMs * dt;
              }
            }
            return {
              distance: Math.round(accumulatedDistance),
              speed: pt.speed || 0,
              throttle: pt.throttle || 0,
            };
          });

          return { driverNum, points: pointsWithDistance };
        });

        const results = await Promise.all(driverPromises);

        let maxDistance = 0;
        results.forEach((res) => {
          if (res.points.length > 0) {
            const lastDist = res.points[res.points.length - 1].distance;
            if (lastDist > maxDistance) maxDistance = lastDist;
          }
        });

        if (maxDistance === 0) {
          throw new Error('No telemetry could be isolated for the fastest lap of the selected drivers.');
        }

        const step = 10;
        const normalizedGrid = [];

        for (let d = 0; d <= maxDistance; d += step) {
          const pt = { distance: d };

          results.forEach(({ driverNum, points }) => {
            if (!points || points.length === 0) return;
            const driverInfo = normalizedDrivers.find((item) => Number(item.driver_number) === Number(driverNum));
            const acronym = driverInfo?.name_acronym || `#${driverNum}`;

            let closest = points[0];
            let minDiff = Math.abs(points[0].distance - d);

            for (let i = 1; i < points.length; i++) {
              const diff = Math.abs(points[i].distance - d);
              if (diff < minDiff) {
                minDiff = diff;
                closest = points[i];
              }
            }

            pt[`${acronym}_speed`] = closest.speed;
            pt[`${acronym}_throttle`] = closest.throttle;
          });

          normalizedGrid.push(pt);
        }

        if (isMounted) {
          setTelemetryData(normalizedGrid);
          setTelemetryLoading(false);
        }
      } catch (err) {
        if (isMounted) {
          setTelemetryError(err.message || 'Error loading telemetry');
          setTelemetryLoading(false);
        }
      }
    };

    fetchRealTelemetry();
    return () => { isMounted = false; };
  }, [telemetryRequested, sessionKey, JSON.stringify(selectedDrivers), fastestLapByDriver, normalizedDrivers]);

  const activeAcronyms = useMemo(() => {
    return selectedDrivers.map((num) => {
      const d = normalizedDrivers.find((item) => Number(item.driver_number) === Number(num));
      return d?.name_acronym || `#${num}`;
    });
  }, [selectedDrivers, normalizedDrivers]);

  const chartDataWithDelta = useMemo(() => {
    if (telemetryData.length === 0 || activeAcronyms.length < 2) return telemetryData;

    const refDriver = activeAcronyms[0];
    const compDriver = activeAcronyms[1];
    let runningDelta = 0;

    return telemetryData.map((pt, idx, arr) => {
      const row = { ...pt };
      if (idx > 0) {
        const stepDist = pt.distance - arr[idx - 1].distance;
        const vRef = (pt[`${refDriver}_speed`] / 3.6) || 1;
        const vComp = (pt[`${compDriver}_speed`] / 3.6) || 1;

        const dt = stepDist / vComp - stepDist / vRef;
        runningDelta += dt;
      }
      row[`delta_${compDriver}_vs_${refDriver}`] = parseFloat(runningDelta.toFixed(3));
      return row;
    });
  }, [telemetryData, activeAcronyms]);

  const toggleDriverSelection = (driverNum) => {
    if (selectedDrivers.includes(driverNum)) {
      if (selectedDrivers.length > 1) {
        setSelectedDrivers(selectedDrivers.filter((id) => id !== driverNum));
      }
    } else if (selectedDrivers.length < MAX_COMPARE_DRIVERS) {
      setSelectedDrivers([...selectedDrivers, driverNum]);
    }
  };

  const currentHoverPt = useMemo(() => {
    if (hoverDistance === null || hoverDistance === undefined || telemetryData.length === 0) return null;
    const targetDist = Number(hoverDistance);
    return telemetryData.find((d) => d.distance >= targetDist) || telemetryData[telemetryData.length - 1];
  }, [hoverDistance, telemetryData]);

  const { svgTrackPath, scaledHoverDots } = useMemo(() => {
    const pts = trackBounds?.points || [];
    if (pts.length === 0) return { svgTrackPath: '', scaledHoverDots: [] };

    const { minX, maxX, minY, maxY, totalDist } = trackBounds;
    const padding = 30;
    const viewWidth = 300;
    const viewHeight = 450;

    const scaleX = (viewWidth - padding * 2) / (maxX - minX || 1);
    const scaleY = (viewHeight - padding * 2) / (maxY - minY || 1);
    const scale = Math.min(scaleX, scaleY);

    const mapPt = (x, y) => ({
      x: padding + (x - minX) * scale,
      y: viewHeight - (padding + (y - minY) * scale),
    });

    const path = pts.reduce((acc, pt, i) => {
      const scaled = mapPt(pt.x, pt.y);
      return `${acc} ${i === 0 ? 'M' : 'L'} ${scaled.x} ${scaled.y}`;
    }, '');

    const dots = [];
    if (hoverDistance !== null && telemetryData.length > 0) {
      const maxTelemetryDist = telemetryData[telemetryData.length - 1].distance || 1;
      const targetTrackDist = (hoverDistance / maxTelemetryDist) * (totalDist || 1);

      let closestPt = pts[0];
      let minDiff = Math.abs(pts[0].trackDist - targetTrackDist);
      for (let i = 1; i < pts.length; i++) {
        const diff = Math.abs(pts[i].trackDist - targetTrackDist);
        if (diff < minDiff) {
          minDiff = diff;
          closestPt = pts[i];
        }
      }

      const scaledPos = mapPt(closestPt.x, closestPt.y);

      activeAcronyms.forEach((acronym) => {
        const driverObj = normalizedDrivers.find((d) => d.name_acronym === acronym);
        const color = driverObj?.team_colour ? `#${driverObj.team_colour.replace('#', '')}` : '#38bdf8';
        dots.push({ acronym, color, ...scaledPos });
      });
    }

    return { svgTrackPath: path, scaledHoverDots: dots };
  }, [telemetryData, trackBounds, hoverDistance, activeAcronyms, normalizedDrivers]);

  const handleChartsMouseEnter = () => {
    if (!telemetryRequested) setTelemetryRequested(true);
  };

  if (allLapsState.loading && !allLapsState.loaded) {
    return <div className="p-8 text-xs font-mono text-slate-400 animate-pulse">Loading session lap data...</div>;
  }

  if (allLapsState.error) {
    return <div className="p-8 text-xs font-mono text-red-400">Error: {allLapsState.error}</div>;
  }

  if (allLapsState.loaded && topDrivers.length === 0) {
    return (
      <div className="p-8 text-xs font-mono text-slate-500 uppercase tracking-widest text-center">
        No valid lap times found to rank drivers for this session.
      </div>
    );
  }

  return (
    <div className="space-y-6 font-mono text-slate-100 p-2">
      <div className="border-b border-slate-800 pb-4">
        <p className="text-[10px] text-slate-500 uppercase tracking-widest mb-1 font-bold">
          TOP {MAX_COMPARE_DRIVERS} — FASTEST LAPS OF THE SESSION
        </p>

        <div className="flex flex-wrap gap-4 mt-2">
          {topDrivers.map((d) => {
            const isChecked = selectedDrivers.includes(d.driver_number);
            const teamHex = d.team_colour ? `#${d.team_colour.replace('#', '')}` : '#3b82f6';

            return (
              <label
                key={d.driver_number}
                className={`flex items-center gap-2 px-3 py-1 rounded border text-xs font-bold cursor-pointer transition-colors ${
                  isChecked
                    ? 'bg-slate-900 border-slate-700 text-white'
                    : 'bg-slate-950 border-slate-900 text-slate-500 hover:text-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggleDriverSelection(d.driver_number)}
                  className="rounded bg-slate-950 border-slate-700 text-red-600 focus:ring-0"
                />
                <span style={{ color: isChecked ? teamHex : '#64748b' }}>
                  {d.name_acronym}
                </span>
                <span className="text-slate-500 font-normal">{formatLapTime(d.fastestLap)}</span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Track Outline with Interactive Hover Marker */}
        <div className="lg:col-span-4 bg-slate-900/40 border border-slate-800 rounded-xl p-4 flex flex-col justify-between items-center relative min-h-[400px]">
          <svg viewBox="0 0 300 450" className="w-full h-full max-h-[400px]">
            {svgTrackPath && (
              <path
                d={svgTrackPath}
                fill="none"
                stroke="#334155"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {scaledHoverDots.map((dot) => (
              <g key={dot.acronym} transform={`translate(${dot.x}, ${dot.y})`}>
                <circle r="6" fill={dot.color} opacity="0.3" className="animate-ping" />
                <circle r="4" fill={dot.color} stroke="#000000" strokeWidth="1.5" />
              </g>
            ))}
          </svg>

          <div className="w-full flex justify-between items-center text-[11px] text-slate-500 border-t border-slate-800/80 pt-2 font-mono">
            <span>TRACK DISTANCE</span>
            <span className="text-white font-bold">
              {hoverDistance !== null ? `${hoverDistance} m` : '0 m'}
            </span>
          </div>
        </div>

        {/* Telemetry Line Charts — data only loads once the user hovers here */}
        <div
          className="lg:col-span-8 flex flex-col gap-4 relative"
          onMouseEnter={handleChartsMouseEnter}
        >
          {!telemetryRequested && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-950/70 backdrop-blur-sm rounded-xl border border-dashed border-slate-800">
              <MousePointerClick size={22} className="text-slate-500" />
              <p className="text-xs text-slate-400 uppercase tracking-widest font-bold">
                Hover here to load telemetry
              </p>
              <p className="text-[10px] text-slate-600 max-w-xs text-center px-4">
                Speed, throttle and delta for the selected drivers' fastest laps load on demand.
              </p>
            </div>
          )}

          {telemetryRequested && telemetryLoading && (
            <div className="flex items-center justify-center py-16 text-slate-500">
              <span className="text-xs font-mono uppercase tracking-widest animate-pulse">
                Loading fastest-lap telemetry...
              </span>
            </div>
          )}

          {telemetryRequested && !telemetryLoading && telemetryError && (
            <div className="flex items-center justify-center py-16 text-red-400 text-xs font-mono text-center px-4">
              {telemetryError}
            </div>
          )}

          {telemetryRequested && !telemetryLoading && !telemetryError && telemetryData.length > 0 && (
            <>
              {/* SPEED CHART */}
              <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-3">
                <div className="flex justify-between items-center text-xs mb-2 px-1">
                  <span className="font-bold text-slate-400">SPEED</span>
                  <div className="flex gap-4 text-[11px]">
                    {activeAcronyms.map((acronym) => {
                      const driverObj = normalizedDrivers.find((d) => d.name_acronym === acronym);
                      const color = driverObj?.team_colour ? `#${driverObj.team_colour.replace('#', '')}` : '#38bdf8';
                      const val = currentHoverPt ? currentHoverPt[`${acronym}_speed`] : null;

                      return (
                        <span key={acronym} style={{ color }}>
                          {acronym} {val !== null && val !== undefined ? `${val} km/h` : ''}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <div className="h-32 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={chartDataWithDelta}
                      onMouseMove={(e) => {
                        if (e && e.activeLabel !== undefined && e.activeLabel !== null) {
                          setHoverDistance(Number(e.activeLabel));
                        }
                      }}
                      onMouseLeave={() => setHoverDistance(null)}
                    >
                      <XAxis dataKey="distance" hide />
                      <YAxis domain={['auto', 'auto']} hide />
                      <Tooltip content={() => null} />
                      {activeAcronyms.map((acronym) => {
                        const driverObj = normalizedDrivers.find((d) => d.name_acronym === acronym);
                        const color = driverObj?.team_colour ? `#${driverObj.team_colour.replace('#', '')}` : '#38bdf8';
                        return (
                          <Line
                            key={acronym}
                            type="monotone"
                            dataKey={`${acronym}_speed`}
                            stroke={color}
                            strokeWidth={1.5}
                            dot={false}
                            isAnimationActive={false}
                          />
                        );
                      })}
                      {hoverDistance !== null && (
                        <ReferenceLine x={hoverDistance} stroke="#ffffff" strokeDasharray="3 3" />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* THROTTLE CHART */}
              <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-3">
                <div className="flex justify-between items-center text-xs mb-2 px-1">
                  <span className="font-bold text-slate-400">THROTTLE</span>
                  <div className="flex gap-4 text-[11px]">
                    {activeAcronyms.map((acronym) => {
                      const driverObj = normalizedDrivers.find((d) => d.name_acronym === acronym);
                      const color = driverObj?.team_colour ? `#${driverObj.team_colour.replace('#', '')}` : '#38bdf8';
                      const val = currentHoverPt ? currentHoverPt[`${acronym}_throttle`] : null;

                      return (
                        <span key={acronym} style={{ color }}>
                          {acronym} {val !== null && val !== undefined ? `${val}%` : ''}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <div className="h-28 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={chartDataWithDelta}
                      onMouseMove={(e) => {
                        if (e && e.activeLabel !== undefined && e.activeLabel !== null) {
                          setHoverDistance(Number(e.activeLabel));
                        }
                      }}
                      onMouseLeave={() => setHoverDistance(null)}
                    >
                      <XAxis dataKey="distance" hide />
                      <YAxis domain={[0, 100]} hide />
                      <Tooltip content={() => null} />
                      {activeAcronyms.map((acronym) => {
                        const driverObj = normalizedDrivers.find((d) => d.name_acronym === acronym);
                        const color = driverObj?.team_colour ? `#${driverObj.team_colour.replace('#', '')}` : '#38bdf8';
                        return (
                          <Line
                            key={acronym}
                            type="monotone"
                            dataKey={`${acronym}_throttle`}
                            stroke={color}
                            strokeWidth={1.5}
                            dot={false}
                            isAnimationActive={false}
                          />
                        );
                      })}
                      {hoverDistance !== null && (
                        <ReferenceLine x={hoverDistance} stroke="#ffffff" strokeDasharray="3 3" />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* DELTA CHART */}
              {activeAcronyms.length > 1 && (
                <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-3">
                  <div className="flex justify-between items-center text-xs mb-2 px-1">
                    <span className="font-bold text-slate-400 uppercase">
                      DELTA TO {activeAcronyms[0]} (S)
                    </span>
                    <span className="text-[11px] text-amber-400 font-bold">
                      {currentHoverPt && currentHoverPt[`delta_${activeAcronyms[1]}_vs_${activeAcronyms[0]}`] !== undefined
                        ? `${currentHoverPt[`delta_${activeAcronyms[1]}_vs_${activeAcronyms[0]}`]} s`
                        : ''}
                    </span>
                  </div>
                  <div className="h-24 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={chartDataWithDelta}
                        onMouseMove={(e) => {
                          if (e && e.activeLabel !== undefined && e.activeLabel !== null) {
                            setHoverDistance(Number(e.activeLabel));
                          }
                        }}
                        onMouseLeave={() => setHoverDistance(null)}
                      >
                        <XAxis dataKey="distance" hide />
                        <YAxis hide />
                        <Tooltip content={() => null} />
                        <ReferenceLine y={0} stroke="#475569" strokeDasharray="2 2" />
                        <Line
                          type="monotone"
                          dataKey={`delta_${activeAcronyms[1]}_vs_${activeAcronyms[0]}`}
                          stroke="#f59e0b"
                          strokeWidth={1.5}
                          dot={false}
                          isAnimationActive={false}
                        />
                        {hoverDistance !== null && (
                          <ReferenceLine x={hoverDistance} stroke="#ffffff" strokeDasharray="3 3" />
                        )}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}