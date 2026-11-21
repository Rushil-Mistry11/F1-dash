import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine
} from 'recharts';
import { MousePointerClick, Gauge, Zap, Timer, MapPin, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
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
  const [hoverTime, setHoverTime] = useState(null);
  const [telemetryData, setTelemetryData] = useState([]);
  const [trackPointsByDriver, setTrackPointsByDriver] = useState({});
  const [trackLoading, setTrackLoading] = useState(false);

  // Track map Zoom & Pan states
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  const [telemetryRequested, setTelemetryRequested] = useState(false);
  const [telemetryLoading, setTelemetryLoading] = useState(false);
  const [telemetryError, setTelemetryError] = useState(null);
  const requestedKeyRef = useRef(null);

  // 1. Normalize driver metadata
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

  // 2. Fetch session laps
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

  // Extract fastest valid lap per driver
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

  // Rank top drivers by fastest lap
 // 1. Rank ALL drivers with valid laps by fastest lap time
  const allRankedDrivers = useMemo(() => {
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
      .sort((a, b) => a.fastestLap - b.fastestLap);
  }, [fastestLapByDriver, normalizedDrivers]);

  // 2. Default initial selection to top drivers (up to MAX_COMPARE_DRIVERS)
  useEffect(() => {
    if (allRankedDrivers.length > 0 && selectedDrivers.length === 0) {
      setSelectedDrivers(allRankedDrivers.slice(0, MAX_COMPARE_DRIVERS).map((d) => d.driver_number));
    }
  }, [allRankedDrivers]);

  // 3. Fetch driver track traces
  useEffect(() => {
    if (!sessionKey || selectedDrivers.length === 0) return;

    const driversNeeded = selectedDrivers.filter((num) => {
      const lap = fastestLapByDriver[num];
      return !trackPointsByDriver[num] && lap?.date_start && lap?.lap_duration;
    });
    if (driversNeeded.length === 0) return;

    let isMounted = true;
    setTrackLoading(true);

    const fetchAll = async () => {
      try {
        const results = await Promise.all(
          driversNeeded.map(async (num) => {
            const lap = fastestLapByDriver[num];
            const lapStartIso = lap.date_start;
            const lapEndIso = new Date(
              new Date(lapStartIso).getTime() + lap.lap_duration * 1000
            ).toISOString();

            const locations = await apiService.getLocationData(sessionKey, num, lapStartIso, lapEndIso);
            const validLocs = Array.isArray(locations)
              ? locations.filter((p) => p.x !== null && p.y !== null && (p.x !== 0 || p.y !== 0))
              : [];

            let cumDist = 0;
            const startMs = new Date(lapStartIso).getTime();
            const pointsWithMeta = validLocs.map((pt, idx, arr) => {
              if (idx > 0) {
                const dx = pt.x - arr[idx - 1].x;
                const dy = pt.y - arr[idx - 1].y;
                cumDist += Math.sqrt(dx * dx + dy * dy);
              }
              const elapsedTime = pt.date ? (new Date(pt.date).getTime() - startMs) / 1000 : 0;
              return { x: pt.x, y: pt.y, trackDist: cumDist, elapsedTime };
            });

            return { num, points: pointsWithMeta };
          })
        );

        if (!isMounted) return;
        setTrackPointsByDriver((prev) => {
          const next = { ...prev };
          results.forEach(({ num, points }) => {
            if (points.length > 0) next[num] = points;
          });
          return next;
        });
      } catch (err) {
        console.warn('Track layout fetch error:', err);
      } finally {
        if (isMounted) setTrackLoading(false);
      }
    };

    fetchAll();
    return () => { isMounted = false; };
  }, [sessionKey, JSON.stringify(selectedDrivers), fastestLapByDriver]);

  // 4. Fetch telemetry (X-axis structured around Elapsed Time)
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
            return { driverNum, points: [], duration: 0 };
          }

          const lapStartIso = fastestLap.date_start;
          const lapEndIso = new Date(
            new Date(lapStartIso).getTime() + fastestLap.lap_duration * 1000
          ).toISOString();

          const lapTelemetry = await apiService.getCarDataRange(sessionKey, driverNum, lapStartIso, lapEndIso);

          if (!Array.isArray(lapTelemetry) || lapTelemetry.length === 0) {
            return { driverNum, points: [], duration: fastestLap.lap_duration };
          }

          const lapStartMs = new Date(lapStartIso).getTime();
          const lapEndMs = new Date(lapEndIso).getTime();
          const boundedTelemetry = lapTelemetry.filter((pt) => {
            const t = new Date(pt.date).getTime();
            return t >= lapStartMs && t <= lapEndMs;
          });

          let accumulatedDistance = 0;
          const pointsWithTime = boundedTelemetry.map((pt, idx, arr) => {
            const elapsedTime = (new Date(pt.date).getTime() - lapStartMs) / 1000;
            if (idx > 0) {
              const dt = (new Date(pt.date).getTime() - new Date(arr[idx - 1].date).getTime()) / 1000;
              const speedMs = (pt.speed || 0) / 3.6;
              if (dt > 0 && dt < 2) {
                accumulatedDistance += speedMs * dt;
              }
            }
            return {
              elapsedTime: parseFloat(elapsedTime.toFixed(2)),
              distance: Math.round(accumulatedDistance),
              speed: pt.speed || 0,
              throttle: pt.throttle || 0,
            };
          });

          return { driverNum, points: pointsWithTime, duration: fastestLap.lap_duration };
        });

        const results = await Promise.all(driverPromises);

        let maxDuration = 0;
        results.forEach((res) => {
          if (res.duration > maxDuration) maxDuration = res.duration;
        });

        if (maxDuration === 0) {
          throw new Error('No telemetry could be isolated for the fastest lap of the selected drivers.');
        }

        const stepTime = 0.1; // 100ms time step
        const normalizedGrid = [];

        for (let t = 0; t <= maxDuration; t += stepTime) {
          const timeKey = parseFloat(t.toFixed(1));
          const pt = { time: timeKey };

          results.forEach(({ driverNum, points }) => {
            if (!points || points.length === 0) return;
            const driverInfo = normalizedDrivers.find((item) => Number(item.driver_number) === Number(driverNum));
            const acronym = driverInfo?.name_acronym || `#${driverNum}`;

            let closest = points[0];
            let minDiff = Math.abs(points[0].elapsedTime - timeKey);

            for (let i = 1; i < points.length; i++) {
              const diff = Math.abs(points[i].elapsedTime - timeKey);
              if (diff < minDiff) {
                minDiff = diff;
                closest = points[i];
              }
            }

            pt[`${acronym}_speed`] = closest.speed;
            pt[`${acronym}_throttle`] = closest.throttle;
            pt[`${acronym}_distance`] = closest.distance;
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

    return telemetryData.map((pt) => {
      const distRef = pt[`${refDriver}_distance`] || 0;
      const distComp = pt[`${compDriver}_distance`] || 0;
      const deltaDist = distComp - distRef;

      return {
        ...pt,
        [`delta_${compDriver}_vs_${refDriver}`]: parseFloat(deltaDist.toFixed(1)),
      };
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
    if (hoverTime === null || hoverTime === undefined || telemetryData.length === 0) return null;
    const targetTime = Number(hoverTime);
    return telemetryData.find((d) => d.time >= targetTime) || telemetryData[telemetryData.length - 1];
  }, [hoverTime, telemetryData]);

  // Bounds for Map Projection
  const combinedBounds = useMemo(() => {
    const allPoints = Object.values(trackPointsByDriver).flat();
    if (allPoints.length === 0) return null;
    const xVals = allPoints.map((p) => p.x);
    const yVals = allPoints.map((p) => p.y);
    return {
      minX: Math.min(...xVals),
      maxX: Math.max(...xVals),
      minY: Math.min(...yVals),
      maxY: Math.max(...yVals),
    };
  }, [trackPointsByDriver]);

  const { svgTrackPath, scaledHoverDots, startFinishPt } = useMemo(() => {
    if (!combinedBounds) return { svgTrackPath: '', scaledHoverDots: [], startFinishPt: null };

    const { minX, maxX, minY, maxY } = combinedBounds;
    const padding = 35;
    const viewWidth = 320;
    const viewHeight = 440;

    const scaleX = (viewWidth - padding * 2) / (maxX - minX || 1);
    const scaleY = (viewHeight - padding * 2) / (maxY - minY || 1);
    const scale = Math.min(scaleX, scaleY);

    const mapPt = (x, y) => ({
      x: padding + (x - minX) * scale,
      y: viewHeight - (padding + (y - minY) * scale),
    });

    const referenceDriver = selectedDrivers.find((num) => trackPointsByDriver[num]);
    const referencePoints = referenceDriver ? trackPointsByDriver[referenceDriver] : [];

    const path = referencePoints.reduce((acc, pt, i) => {
      const scaled = mapPt(pt.x, pt.y);
      return `${acc} ${i === 0 ? 'M' : 'L'} ${scaled.x} ${scaled.y}`;
    }, '');

    const sfPt = referencePoints.length > 0 ? mapPt(referencePoints[0].x, referencePoints[0].y) : null;

    const dots = [];
    if (hoverTime !== null && telemetryData.length > 0) {
      activeAcronyms.forEach((acronym) => {
        const driverObj = normalizedDrivers.find((d) => d.name_acronym === acronym);
        if (!driverObj) return;

        const driverPoints = trackPointsByDriver[driverObj.driver_number];
        if (!driverPoints || driverPoints.length === 0) return;

        let closestPt = driverPoints[0];
        let minDiff = Math.abs(driverPoints[0].elapsedTime - hoverTime);
        for (let i = 1; i < driverPoints.length; i++) {
          const diff = Math.abs(driverPoints[i].elapsedTime - hoverTime);
          if (diff < minDiff) {
            minDiff = diff;
            closestPt = driverPoints[i];
          }
        }

        const scaledPos = mapPt(closestPt.x, closestPt.y);
        const color = driverObj?.team_colour ? `#${driverObj.team_colour.replace('#', '')}` : '#38bdf8';
        dots.push({ acronym, color, ...scaledPos });
      });
    }

    return { svgTrackPath: path, scaledHoverDots: dots, startFinishPt: sfPt };
  }, [combinedBounds, trackPointsByDriver, hoverTime, telemetryData, activeAcronyms, normalizedDrivers, selectedDrivers]);

  // Dynamic ViewBox calculation for Track Map Zoom and Pan
  const trackViewBox = useMemo(() => {
    const baseW = 320;
    const baseH = 440;
    const w = baseW / zoomLevel;
    const h = baseH / zoomLevel;
    const x = (baseW - w) / 2 - panOffset.x;
    const y = (baseH - h) / 2 - panOffset.y;
    return `${x} ${y} ${w} ${h}`;
  }, [zoomLevel, panOffset]);

  // Zoom controls
  const handleZoomIn = () => setZoomLevel((prev) => Math.min(prev + 0.5, 4));
  const handleZoomOut = () => {
    setZoomLevel((prev) => {
      const next = Math.max(prev - 0.5, 1);
      if (next === 1) setPanOffset({ x: 0, y: 0 });
      return next;
    });
  };
  const handleResetZoom = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
  };

  // Pan controls
  const handleMouseDown = (e) => {
    if (zoomLevel <= 1) return;
    setIsPanning(true);
    setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
  };

  const handleMouseMove = (e) => {
    if (!isPanning) return;
    setPanOffset({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUp = () => setIsPanning(false);

  const handleChartsMouseEnter = () => {
    if (!telemetryRequested) setTelemetryRequested(true);
  };

  if (allLapsState.loading && !allLapsState.loaded) {
    return (
      <div className="p-8 flex items-center justify-center gap-3 text-xs font-mono text-slate-400 animate-pulse bg-slate-950 rounded-xl border border-slate-900">
        <Timer size={16} className="text-blue-500 animate-spin" />
        Loading telemetry and lap data...
      </div>
    );
  }

  if (allLapsState.error) {
    return <div className="p-8 text-xs font-mono text-red-400 bg-slate-950 rounded-xl border border-red-950/50">Error: {allLapsState.error}</div>;
  }

  return (
    <div className="space-y-6 font-mono text-slate-100 p-2">
      {/* Top Controls */}
      <div className="border-b border-slate-800/80 pb-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-[10px] text-slate-500 uppercase tracking-widest font-bold flex items-center gap-1.5">
            <Gauge size={12} className="text-blue-500" />
            Fastest Lap Telemetry Comparison
          </p>
          <p className="text-xs text-slate-400 font-sans mt-0.5">Select up to {MAX_COMPARE_DRIVERS} drivers to compare telemetry over elapsed lap time.</p>
        </div>

       {/* Top Controls Toolbar */}
        <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto pr-1 custom-scrollbar">
          {allRankedDrivers.map((d) => {
            const isChecked = selectedDrivers.includes(d.driver_number);
            const teamHex = d.team_colour ? `#${d.team_colour.replace('#', '')}` : '#3b82f6';

            return (
              <button
                key={d.driver_number}
                onClick={() => toggleDriverSelection(d.driver_number)}
                className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-all ${
                  isChecked
                    ? 'bg-slate-900 border-slate-700 text-white shadow-md shadow-black/40'
                    : 'bg-slate-950/60 border-slate-900 text-slate-500 hover:text-slate-300 hover:border-slate-800'
                }`}
              >
                <div
                  className={`w-2 h-2 rounded-full transition-transform ${isChecked ? 'scale-125' : 'opacity-40'}`}
                  style={{ backgroundColor: teamHex }}
                />
                <span>{d.name_acronym}</span>
                <span className="text-[11px] font-normal text-slate-400 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800/60">
                  {formatLapTime(d.fastestLap)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Track Outline Map Visualizer */}
        <div className="lg:col-span-4 bg-slate-950/80 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between items-center relative min-h-105 shadow-inner overflow-hidden">
          <div className="w-full flex justify-between items-center border-b border-slate-800/60 pb-2 mb-2 z-10">
            <span className="text-[10px] text-slate-400 font-bold tracking-wider uppercase flex items-center gap-1">
              <MapPin size={12} className="text-emerald-400" /> Track Map
            </span>
            
            {/* Zoom controls toolbar */}
            <div className="flex items-center gap-1">
              <button
                onClick={handleZoomIn}
                title="Zoom In"
                className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 transition-colors"
              >
                <ZoomIn size={12} />
              </button>
              <button
                onClick={handleZoomOut}
                title="Zoom Out"
                className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 transition-colors"
              >
                <ZoomOut size={12} />
              </button>
              <button
                onClick={handleResetZoom}
                title="Reset View"
                className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 transition-colors"
              >
                <RotateCcw size={12} />
              </button>
              <span className="text-[10px] text-slate-500 font-mono ml-2">
                {hoverTime !== null ? `${hoverTime.toFixed(1)}s` : `${zoomLevel.toFixed(1)}x`}
              </span>
            </div>
          </div>

          <svg
            viewBox={trackViewBox}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            className={`w-full h-full max-h-90 my-auto drop-shadow-[0_0_12px_rgba(15,23,42,0.6)] ${
              zoomLevel > 1 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
            }`}
          >
            <defs>
              {scaledHoverDots.map((dot) => (
                <radialGradient key={`grad-${dot.acronym}`} id={`glow-${dot.acronym}`}>
                  <stop offset="0%" stopColor={dot.color} stopOpacity="0.8" />
                  <stop offset="100%" stopColor={dot.color} stopOpacity="0" />
                </radialGradient>
              ))}
            </defs>

            {/* Track Base Path */}
            {svgTrackPath && (
              <>
                <path
                  d={svgTrackPath}
                  fill="none"
                  stroke="#1e293b"
                  strokeWidth={8 / Math.sqrt(zoomLevel)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={svgTrackPath}
                  fill="none"
                  stroke="#334155"
                  strokeWidth={3 / Math.sqrt(zoomLevel)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            )}

            {/* Start/Finish Marker */}
            {startFinishPt && (
              <g transform={`translate(${startFinishPt.x}, ${startFinishPt.y})`}>
                <line
                  x1={-6 / Math.sqrt(zoomLevel)}
                  y1="0"
                  x2={6 / Math.sqrt(zoomLevel)}
                  y2="0"
                  stroke="#ef4444"
                  strokeWidth={2.5 / Math.sqrt(zoomLevel)}
                />
              </g>
            )}

            {/* Dynamic Hover Dots */}
            {scaledHoverDots.map((dot) => (
              <g key={dot.acronym} transform={`translate(${dot.x}, ${dot.y})`} className="transition-all duration-75">
                <circle r={14 / Math.sqrt(zoomLevel)} fill={`url(#glow-${dot.acronym})`} className="animate-pulse" />
                <circle r={6 / Math.sqrt(zoomLevel)} fill="none" stroke={dot.color} strokeWidth={1.5 / Math.sqrt(zoomLevel)} opacity="0.9" />
                <circle r={3.5 / Math.sqrt(zoomLevel)} fill={dot.color} stroke="#090d16" strokeWidth={1 / Math.sqrt(zoomLevel)} />
                <text
                  y={-10 / Math.sqrt(zoomLevel)}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={Math.max(6, 9 / Math.sqrt(zoomLevel))}
                  fontWeight="bold"
                  className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
                >
                  {dot.acronym}
                </text>
              </g>
            ))}
          </svg>

          {!svgTrackPath && trackLoading && (
            <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-500 font-mono uppercase tracking-widest animate-pulse bg-slate-950/60 backdrop-blur-xs">
              Loading track layout...
            </div>
          )}

          <div className="w-full flex justify-between items-center text-[10px] text-slate-500 border-t border-slate-800/60 pt-2 z-10">
            <span>START/FINISH LINE</span>
            <span className="text-slate-400 font-semibold">TIME-ALIGNED SPATIAL TRACE</span>
          </div>
        </div>

        {/* Telemetry Charts Container */}
        <div
          className="lg:col-span-8 flex flex-col gap-4 relative"
          onMouseEnter={handleChartsMouseEnter}
        >
          {!telemetryRequested && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-slate-950/80 backdrop-blur-md rounded-xl border border-dashed border-slate-800 transition-all">
              <MousePointerClick size={24} className="text-blue-400 animate-bounce" />
              <p className="text-xs text-slate-300 uppercase tracking-widest font-bold">
                Hover to load telemetry
              </p>
              <p className="text-[11px] text-slate-500 max-w-xs text-center px-4 font-sans">
                Fetches and aligns speed, throttle, and spatial deltas on demand for top drivers.
              </p>
            </div>
          )}

          {telemetryRequested && telemetryLoading && (
            <div className="flex items-center justify-center py-24 text-slate-500 bg-slate-950/40 border border-slate-900 rounded-xl">
              <span className="text-xs font-mono uppercase tracking-widest animate-pulse flex items-center gap-2">
                <Zap size={14} className="text-amber-400 animate-bounce" /> Loading telemetry...
              </span>
            </div>
          )}

          {telemetryRequested && !telemetryLoading && telemetryError && (
            <div className="flex items-center justify-center py-20 text-red-400 text-xs font-mono text-center px-4 bg-slate-950/40 border border-red-950/30 rounded-xl">
              {telemetryError}
            </div>
          )}

          {telemetryRequested && !telemetryLoading && !telemetryError && telemetryData.length > 0 && (
            <>
              {/* Speed Chart */}
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3.5 shadow-sm">
                <div className="flex justify-between items-center text-xs mb-2 px-1">
                  <span className="font-bold text-slate-400 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                    <Gauge size={12} className="text-blue-400" /> Speed (km/h)
                  </span>
                  <div className="flex gap-4 text-[11px]">
                    {activeAcronyms.map((acronym) => {
                      const driverObj = normalizedDrivers.find((d) => d.name_acronym === acronym);
                      const color = driverObj?.team_colour ? `#${driverObj.team_colour.replace('#', '')}` : '#38bdf8';
                      const val = currentHoverPt ? currentHoverPt[`${acronym}_speed`] : null;

                      return (
                        <span key={acronym} className="font-bold" style={{ color }}>
                          {acronym}: {val !== null && val !== undefined ? `${val} km/h` : '—'}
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
                          setHoverTime(Number(e.activeLabel));
                        }
                      }}
                      onMouseLeave={() => setHoverTime(null)}
                    >
                      <XAxis dataKey="time" hide />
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
                            strokeWidth={1.75}
                            dot={false}
                            isAnimationActive={false}
                          />
                        );
                      })}
                      {hoverTime !== null && (
                        <ReferenceLine x={hoverTime} stroke="#64748b" strokeDasharray="3 3" />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Throttle Chart */}
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3.5 shadow-sm">
                <div className="flex justify-between items-center text-xs mb-2 px-1">
                  <span className="font-bold text-slate-400 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                    <Zap size={12} className="text-amber-400" /> Throttle (%)
                  </span>
                  <div className="flex gap-4 text-[11px]">
                    {activeAcronyms.map((acronym) => {
                      const driverObj = normalizedDrivers.find((d) => d.name_acronym === acronym);
                      const color = driverObj?.team_colour ? `#${driverObj.team_colour.replace('#', '')}` : '#38bdf8';
                      const val = currentHoverPt ? currentHoverPt[`${acronym}_throttle`] : null;

                      return (
                        <span key={acronym} className="font-bold" style={{ color }}>
                          {acronym}: {val !== null && val !== undefined ? `${val}%` : '—'}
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
                          setHoverTime(Number(e.activeLabel));
                        }
                      }}
                      onMouseLeave={() => setHoverTime(null)}
                    >
                      <XAxis dataKey="time" hide />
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
                            strokeWidth={1.75}
                            dot={false}
                            isAnimationActive={false}
                          />
                        );
                      })}
                      {hoverTime !== null && (
                        <ReferenceLine x={hoverTime} stroke="#64748b" strokeDasharray="3 3" />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Distance Delta Chart */}
              {activeAcronyms.length > 1 && (
                <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3.5 shadow-sm">
                  <div className="flex justify-between items-center text-xs mb-2 px-1">
                    <span className="font-bold text-slate-400 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                      <Timer size={12} className="text-emerald-400" /> Gap vs {activeAcronyms[0]} (m)
                    </span>
                    <span className="text-[11px] text-amber-400 font-bold">
                      {currentHoverPt && currentHoverPt[`delta_${activeAcronyms[1]}_vs_${activeAcronyms[0]}`] !== undefined
                        ? `${currentHoverPt[`delta_${activeAcronyms[1]}_vs_${activeAcronyms[0]}`] > 0 ? '+' : ''}${currentHoverPt[`delta_${activeAcronyms[1]}_vs_${activeAcronyms[0]}`]} m`
                        : '—'}
                    </span>
                  </div>
                  <div className="h-24 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={chartDataWithDelta}
                        onMouseMove={(e) => {
                          if (e && e.activeLabel !== undefined && e.activeLabel !== null) {
                            setHoverTime(Number(e.activeLabel));
                          }
                        }}
                        onMouseLeave={() => setHoverTime(null)}
                      >
                        <XAxis dataKey="time" hide />
                        <YAxis hide />
                        <Tooltip content={() => null} />
                        <ReferenceLine y={0} stroke="#475569" strokeDasharray="2 2" />
                        <Line
                          type="monotone"
                          dataKey={`delta_${activeAcronyms[1]}_vs_${activeAcronyms[0]}`}
                          stroke="#f59e0b"
                          strokeWidth={1.75}
                          dot={false}
                          isAnimationActive={false}
                        />
                        {hoverTime !== null && (
                          <ReferenceLine x={hoverTime} stroke="#64748b" strokeDasharray="3 3" />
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