import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import staticDrivers from '../data/drivers.json';

import audiLogo from '../assets/audi1.jpg';
import ferrariLogo from '../assets/ferrari.png';
import mclarenLogo from '../assets/mclaren.png';
import mercedesLogo from '../assets/merc.png';
import rbLogo from '../assets/rb1.png';
import williamsLogo from '../assets/Williams.png';
import astonLogo from '../assets/aston1.png';
import haasLogo from '../assets/haas.png';
import alpineLogo from '../assets/alpine.png';
import visarbLogo from '../assets/visarb.png';
import cadillacLogo from '../assets/cadillac1.png';
import { API_URL } from '../config';

const socket = io(API_URL);

const SEGMENT_COLOR_MAP = {
  2048: 'bg-amber-400',
  2049: 'bg-emerald-500',
  2051: 'bg-purple-500',
  2052: 'bg-purple-500',
  2064: 'bg-pink-600',
};

const getSegmentColor = (status) => {
  const code = Number(status);
  if (!code) return 'bg-slate-700';
  return SEGMENT_COLOR_MAP[code] || 'bg-slate-700';
};

const getTeamLogoSrc = (teamName) => {
  const key = String(teamName || '').toLowerCase();
  if (key.includes('audi')) return audiLogo;
  if (key.includes('ferrari')) return ferrariLogo;
  if (key.includes('mclaren')) return mclarenLogo;
  if (key.includes('mercedes')) return mercedesLogo;
  if (key.includes('aston')) return astonLogo;
  if (key.includes('haas')) return haasLogo;
  if (key.includes('alpine')) return alpineLogo;
  if (key.includes('racing bulls') || key.includes('rb') || key.includes('visa')) return visarbLogo;
  if (key.includes('red bull')) return rbLogo;
  if (key.includes('williams')) return williamsLogo;
  if (key.includes('cadillac')) return cadillacLogo;
  return null;
};

const TeamLogo = ({ teamName, color }) => {
  const src = getTeamLogoSrc(teamName);
  const accent = color || '#cbd5e1';
  const initials = String(teamName || 'F1')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (!src) {
    return (
      <span
        title={teamName || 'F1 Team'}
        className="w-5 h-5 rounded bg-slate-800/90 border border-slate-700/80 flex items-center justify-center text-[8px] font-black shrink-0"
        style={{ color: accent }}
      >
        {initials}
      </span>
    );
  }

  return (
    <span
      title={teamName || 'F1 Team'}
      className="w-5 h-5 rounded bg-slate-100/95 border border-slate-300/30 flex items-center justify-center shrink-0 overflow-hidden shadow-xs"
    >
      <img
        src={src}
        alt={teamName || 'Team Logo'}
        className="w-4 h-4 object-contain"
      />
    </span>
  );
};

const buildInitialRegistry = () => {
  const registry = {};
  Object.keys(staticDrivers).forEach((num) => {
    const d = staticDrivers[num];
    registry[num] = {
      name: d.LastName,
      tla: d.Tla,
      team: d.TeamName,
      color: `#${String(d.TeamColor || 'cbd5e1').replace('#', '')}`,
      position: 99
    };
  });
  return registry;
};

const parseLapTime = (timeStr) => {
  if (!timeStr || timeStr === '--:--' || timeStr === '--') return Infinity;
  const parts = timeStr.split(':');
  if (parts.length === 2) {
    return parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
  }
  return parseFloat(timeStr) || Infinity;
};

const extractFieldValue = (field) => {
  if (field == null) return null;
  if (typeof field === 'string') return field;
  if (typeof field === 'number') return String(field);
  if (typeof field === 'object' && 'Value' in field) return field.Value || null;
  return null;
};

/**
 * Qualifying/practice sends gaps nested in line.Stats, keyed per Q part ("0","1","2").
 * Reads the latest part that has a value. Tries several key casings.
 */
const getNestedStat = (line, keys) => {
  const stats = line?.Stats;
  if (!stats || typeof stats !== 'object') return null;
  const partKeys = Object.keys(stats).sort((a, b) => Number(a) - Number(b));
  for (let i = partKeys.length - 1; i >= 0; i--) {
    const part = stats[partKeys[i]];
    if (!part || typeof part !== 'object') continue;
    for (const k of keys) {
      const v = extractFieldValue(part[k]);
      if (v) return v;
    }
  }
  return null;
};

const formatGap = (diff) => (isFinite(diff) && diff > 0 ? `+${diff.toFixed(3)}` : '--');

const getRawSector = (line, sectorNum) => {
  if (!line || !line.Sectors) return null;
  return line.Sectors[String(sectorNum - 1)] ||
         line.Sectors[sectorNum - 1] ||
         line.Sectors[String(sectorNum)] ||
         line.Sectors[sectorNum] ||
         line[`S${sectorNum}`];
};

const parseSectorData = (rawSector) => {
  if (!rawSector) return { text: '--', val: NaN, segments: [] };

  if (typeof rawSector === 'string') {
    const val = parseFloat(rawSector);
    return { text: rawSector, val: isNaN(val) ? NaN : val, segments: [] };
  }

  const text = rawSector.Value || '--';
  const val = parseFloat(text);

  const rawSegments = rawSector.Segments || rawSector.Sectors || [];
  let segments = [];

  if (Array.isArray(rawSegments)) {
    segments = rawSegments;
  } else if (typeof rawSegments === 'object' && rawSegments !== null) {
    segments = Object.values(rawSegments);
  }

  return {
    text,
    val: isNaN(val) ? NaN : val,
    segments,
    isOverallFastest: !!rawSector.OverallFastest,
    isPersonalFastest: !!rawSector.PersonalFastest
  };
};

const COUNTRY_FLAGS = {
  'Italy': '🇮🇹', 'Spain': '🇪🇸', 'Monaco': '🇲🇨', 'United Kingdom': '🇬🇧',
  'Great Britain': '🇬🇧', 'Belgium': '🇧🇪', 'Netherlands': '🇳🇱', 'Hungary': '🇭🇺',
  'Austria': '🇦🇹', 'Azerbaijan': '🇦🇿', 'Singapore': '🇸🇬', 'Japan': '🇯🇵',
  'United States': '🇺🇸', 'Mexico': '🇲🇽', 'Brazil': '🇧🇷', 'Qatar': '🇶🇦',
  'United Arab Emirates': '🇦🇪', 'Saudi Arabia': '🇸🇦', 'Bahrain': '🇧🇭',
  'Australia': '🇦🇺', 'China': '🇨🇳', 'Canada': '🇨🇦', 'France': '🇫🇷', 'Germany': '🇩🇪'
};

const getCountryFlag = (countryName) => COUNTRY_FLAGS[countryName] || null;

const WIND_COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const getWindCompass = (degrees) => {
  const deg = Number(degrees);
  if (isNaN(deg)) return '';
  return WIND_COMPASS[Math.round(deg / 45) % 8];
};

const getLatestTrackStatus = (statusSeries) => {
  if (!statusSeries || typeof statusSeries !== 'object') return null;
  const entries = Object.values(statusSeries).filter(Boolean);
  if (entries.length === 0) return null;
  return entries.reduce((latest, entry) => {
    if (!latest) return entry;
    return new Date(entry.Utc) > new Date(latest.Utc) ? entry : latest;
  }, null);
};

const TRACK_STATUS_DISPLAY = {
  AllClear: { label: 'TRACK CLEAR', color: 'bg-emerald-600' },
  Yellow: { label: 'YELLOW FLAG', color: 'bg-yellow-500 text-black' },
  DoubleYellow: { label: 'DOUBLE YELLOW', color: 'bg-yellow-500 text-black' },
  Red: { label: 'RED FLAG', color: 'bg-red-600' },
  SCDeployed: { label: 'SAFETY CAR', color: 'bg-orange-500 text-black' },
  VSCDeployed: { label: 'VIRTUAL SAFETY CAR', color: 'bg-orange-500 text-black' },
  VSCEnding: { label: 'VSC ENDING', color: 'bg-orange-400 text-black' }
};

const getTyreBadge = (compound) => {
  const code = String(compound || '').toUpperCase();
  if (code.includes('SOFT') || code === 'S') return { label: 'S', color: 'border-red-500 text-red-500' };
  if (code.includes('MEDIUM') || code === 'M') return { label: 'M', color: 'border-yellow-400 text-yellow-400' };
  if (code.includes('HARD') || code === 'H') return { label: 'H', color: 'border-slate-100 text-slate-100' };
  if (code.includes('INTER') || code === 'I') return { label: 'I', color: 'border-green-500 text-green-500' };
  if (code.includes('WET') || code === 'W') return { label: 'W', color: 'border-blue-500 text-blue-500' };
  return { label: 'H', color: 'border-slate-400 text-slate-400' };
};

export default function LiveTimingTab({ apiLiveSession }) {
  const [isStreamLive, setIsStreamLive] = useState(false);
  const [driverRegistry, setDriverRegistry] = useState(buildInitialRegistry);
  const [masterGridState, setMasterGridState] = useState({});
  const [statsState, setStatsState] = useState({});
  const [tyreState, setTyreState] = useState({});
  const [sessionBests, setSessionBests] = useState({ s1: Infinity, s2: Infinity, s3: Infinity });
  const [meetingInfo, setMeetingInfo] = useState(null);
  const [weather, setWeather] = useState(null);
  const [lapCount, setLapCount] = useState(null);
  const [trackStatusSeries, setTrackStatusSeries] = useState({});

  useEffect(() => {
    const handleLiveStatus = (statusPayload) => {
      const live = !!statusPayload?.isLive;
      setIsStreamLive(live);
      if (!live) {
        setMasterGridState({});
        setStatsState({});
        setTyreState({});
        setMeetingInfo(null);
        setWeather(null);
        setLapCount(null);
        setTrackStatusSeries({});
      }
    };

    const handleDrivers = (liveDriverPayload) => {
      if (!liveDriverPayload) return;
      setDriverRegistry((prev) => {
        const merged = { ...prev };
        Object.keys(liveDriverPayload).forEach((number) => {
          const strNum = String(number);
          const driver = liveDriverPayload[number] || {};
          const fallback = staticDrivers[strNum] || {};
          const existing = merged[strNum] || {};

          const rawColor = driver.TeamColor || fallback.TeamColor;
          const formattedColor = rawColor
            ? `#${String(rawColor).replace('#', '')}`
            : (existing.color || '#cbd5e1');

          merged[strNum] = {
            name: driver.LastName || driver.BroadcastName || fallback.LastName || existing.name || `Driver #${strNum}`,
            tla: driver.Tla || driver.Initials || fallback.Tla || existing.tla || `#${strNum}`,
            team: driver.TeamName || fallback.TeamName || existing.team || 'F1 Entry',
            color: formattedColor,
            position: driver.Line ?? existing.position ?? 99
          };
        });
        return merged;
      });
    };

    const handleStats = (statsPayload) => {
      if (!statsPayload) return;
      setStatsState((prev) => ({ ...prev, ...statsPayload }));
    };

    const handleMeetingInfo = (meetingPayload) => {
      if (!meetingPayload) return;
      setMeetingInfo(meetingPayload);
    };

    const handleWeather = (weatherPayload) => {
      if (!weatherPayload) return;
      setWeather(weatherPayload);
    };

    const handleLapCount = (lapCountPayload) => {
      if (!lapCountPayload) return;
      setLapCount(lapCountPayload);
    };

    const handleSession = (sessionPayload) => {
      if (!sessionPayload?.StatusSeries) return;
      setTrackStatusSeries(sessionPayload.StatusSeries);
    };

    const handleTyres = (tyrePayload) => {
      if (!tyrePayload) return;
      setTyreState((prev) => {
        const updated = { ...prev };
        Object.keys(tyrePayload).forEach((num) => {
          const driverKey = String(num);
          const stints = tyrePayload[num]?.Stints;
          let currentStint = null;

          if (Array.isArray(stints) && stints.length > 0) {
            currentStint = stints[stints.length - 1];
          } else if (typeof stints === 'object' && stints !== null) {
            const stintList = Object.values(stints);
            if (stintList.length > 0) currentStint = stintList[stintList.length - 1];
          }

          if (currentStint) {
            updated[driverKey] = {
              compound: currentStint.Compound || 'H',
              laps: currentStint.TotalLaps ?? currentStint.TyreAge ?? 0
            };
          }
        });
        return updated;
      });
    };

    const handleTelemetry = (telemetryLines) => {
      if (!telemetryLines) return;
      setIsStreamLive(true);

      setMasterGridState((previousState) => {
        const updatedState = { ...previousState };

        Object.keys(telemetryLines).forEach((driverNum) => {
          const strNum = String(driverNum);
          const line = telemetryLines[driverNum];
          const driverState = updatedState[strNum] || {
            pBestsText: { s1: '--', s2: '--', s3: '--' },
            pBestsVal: { s1: Infinity, s2: Infinity, s3: Infinity }
          };

          const prevRawS1 = driverState.s1Parsed?.segments || [];
          const prevRawS2 = driverState.s2Parsed?.segments || [];
          const prevRawS3 = driverState.s3Parsed?.segments || [];

          const parsedS1 = parseSectorData(getRawSector(line, 1));
          const parsedS2 = parseSectorData(getRawSector(line, 2));
          const parsedS3 = parseSectorData(getRawSector(line, 3));

          const mergeMiniList = (prevList, nextList) => {
            const maxLen = Math.max(prevList.length, nextList.length);
            const result = [];
            for (let i = 0; i < maxLen; i++) {
              result.push(nextList[i] !== undefined ? nextList[i] : prevList[i]);
            }
            return result;
          };

          const s1Segments = mergeMiniList(prevRawS1, parsedS1.segments);
          const s2Segments = mergeMiniList(prevRawS2, parsedS2.segments);
          const s3Segments = mergeMiniList(prevRawS3, parsedS3.segments);

          const newPBestsVal = { ...driverState.pBestsVal };
          const newPBestsText = { ...driverState.pBestsText };

          if (!isNaN(parsedS1.val) && parsedS1.val < newPBestsVal.s1) {
            newPBestsVal.s1 = parsedS1.val;
            newPBestsText.s1 = parsedS1.text;
          }
          if (!isNaN(parsedS2.val) && parsedS2.val < newPBestsVal.s2) {
            newPBestsVal.s2 = parsedS2.val;
            newPBestsText.s2 = parsedS2.text;
          }
          if (!isNaN(parsedS3.val) && parsedS3.val < newPBestsVal.s3) {
            newPBestsVal.s3 = parsedS3.val;
            newPBestsText.s3 = parsedS3.text;
          }

          updatedState[strNum] = {
            ...driverState,
            ...line,
            pBestsVal: newPBestsVal,
            pBestsText: newPBestsText,
            s1Parsed: { ...parsedS1, segments: s1Segments },
            s2Parsed: { ...parsedS2, segments: s2Segments },
            s3Parsed: { ...parsedS3, segments: s3Segments }
          };
        });

        return updatedState;
      });

      setSessionBests((prev) => {
        let updated = false;
        const next = { ...prev };
        Object.values(telemetryLines).forEach((line) => {
          const s1Val = parseSectorData(getRawSector(line, 1)).val;
          const s2Val = parseSectorData(getRawSector(line, 2)).val;
          const s3Val = parseSectorData(getRawSector(line, 3)).val;

          if (!isNaN(s1Val) && s1Val < next.s1) { next.s1 = s1Val; updated = true; }
          if (!isNaN(s2Val) && s2Val < next.s2) { next.s2 = s2Val; updated = true; }
          if (!isNaN(s3Val) && s3Val < next.s3) { next.s3 = s3Val; updated = true; }
        });
        return updated ? next : prev;
      });
    };

    const handleConnect = () => {
      socket.emit('request-live-snapshot');
    };

    socket.on('connect', handleConnect);
    socket.on('f1-live-status', handleLiveStatus);
    socket.on('f1-drivers', handleDrivers);
    socket.on('f1-stats', handleStats);
    socket.on('f1-sessioninfo', handleMeetingInfo);
    socket.on('f1-weather', handleWeather);
    socket.on('f1-lapcount', handleLapCount);
    socket.on('f1-session', handleSession);
    socket.on('f1-tyres', handleTyres);
    socket.on('f1-telemetry', handleTelemetry);

    socket.emit('request-live-snapshot');

    return () => {
      socket.off('connect', handleConnect);
      socket.off('f1-live-status', handleLiveStatus);
      socket.off('f1-drivers', handleDrivers);
      socket.off('f1-stats', handleStats);
      socket.off('f1-sessioninfo', handleMeetingInfo);
      socket.off('f1-weather', handleWeather);
      socket.off('f1-lapcount', handleLapCount);
      socket.off('f1-session', handleSession);
      socket.off('f1-tyres', handleTyres);
      socket.off('f1-telemetry', handleTelemetry);
    };
  }, []);

  const isActuallyLive = isStreamLive || Boolean(apiLiveSession);

  if (!isActuallyLive) {
    return (
      <div className="bg-[#0d101d] border border-slate-800/80 rounded-xl py-28 px-6 text-center shadow-xl">
        <div className="text-5xl mb-4">🏁</div>
        <h3 className="text-lg font-bold text-slate-200 uppercase tracking-widest">
          No Session Currently Live
        </h3>
        <p className="text-slate-400 mt-2 max-w-md mx-auto text-sm font-sans">
          The track is currently quiet. Live timing telemetry will automatically appear here as soon as an official F1 session begins.
        </p>
      </div>
    );
  }

  const sessionTypeText = String(meetingInfo?.Type || apiLiveSession?.type || '').toLowerCase();
  const sessionNameText = String(meetingInfo?.Name || '').toLowerCase();
  const isRace =
    sessionTypeText === 'race' ||
    (sessionNameText.includes('race') && !sessionNameText.includes('sprint'));
  const isSprintRace = sessionNameText.includes('sprint') && !sessionNameText.includes('qualifying') && !sessionNameText.includes('shootout');
  const usesRaceGaps = isRace || isSprintRace;

  const baseLeaderboard = Object.keys(masterGridState)
    .map((driverNum) => {
      const strNum = String(driverNum);
      const rawLine = masterGridState[driverNum];
      const statsLine = statsState[driverNum] || {};
      const fallback = staticDrivers[strNum] || {};
      const info = driverRegistry[strNum] || {
        name: fallback.LastName || `#${strNum}`,
        tla: fallback.Tla || `#${strNum}`,
        team: fallback.TeamName || 'F1 Entry',
        color: fallback.TeamColor ? `#${String(fallback.TeamColor).replace('#', '')}` : '#475569'
      };
      const tyre = tyreState[strNum] || { compound: 'H', laps: 0 };

      const s1 = rawLine.s1Parsed || parseSectorData(getRawSector(rawLine, 1));
      const s2 = rawLine.s2Parsed || parseSectorData(getRawSector(rawLine, 2));
      const s3 = rawLine.s3Parsed || parseSectorData(getRawSector(rawLine, 3));

      const getGrade = (sectorObj, sessionBest, personalBest) => {
        if (isNaN(sectorObj.val)) return 'default';
        if (sectorObj.isOverallFastest || sectorObj.val <= sessionBest) return 'purple';
        if (sectorObj.isPersonalFastest || sectorObj.val <= personalBest) return 'green';
        return 'yellow';
      };

      const inPit = rawLine.InPit || rawLine.Pit;

      // Race: IntervalToPositionAhead / GapToLeader at top level of the line.
      // Quali/practice: TimeDiffToPositionAhead / TimeDiffToFastest, top level or nested in Stats[part].
      const gapAheadFeed =
        extractFieldValue(rawLine.IntervalToPositionAhead) ||
        extractFieldValue(rawLine.TimeDiffToPositionAhead) ||
        extractFieldValue(rawLine.TimeDifftoPositionAhead) ||
        getNestedStat(rawLine, ['TimeDiffToPositionAhead', 'TimeDifftoPositionAhead', 'IntervalToPositionAhead']) ||
        null;

      const gapLeaderFeed =
        extractFieldValue(rawLine.GapToLeader) ||
        extractFieldValue(rawLine.TimeDiffToFastest) ||
        extractFieldValue(rawLine.TimeDifftoFastest) ||
        getNestedStat(rawLine, ['TimeDiffToFastest', 'TimeDifftoFastest', 'GapToLeader']) ||
        null;

      const lastLap = rawLine.LastLapTime?.Value || (typeof rawLine.LastLapTime === 'string' ? rawLine.LastLapTime : '--:--');

      const extractedBestLap =
        statsLine.PersonalBestLapTime?.Value ||
        statsLine.BestLapTime?.Value ||
        rawLine.BestLapTime?.Value ||
        (typeof rawLine.BestLapTime === 'string' ? rawLine.BestLapTime : null);

      const bestLap = extractedBestLap && extractedBestLap !== '0.000' ? extractedBestLap : '--:--';

      const position =
        parseInt(rawLine.Position, 10) ||
        parseInt(rawLine.Line, 10) ||
        parseInt(info.position, 10) ||
        99;

      return {
        number: strNum,
        name: info.name || info.tla,
        tla: info.tla,
        team: info.team,
        teamColor: info.color,
        position,
        inPit: !!inPit,
        gapAheadFeed,
        gapLeaderFeed,
        tyreCompound: tyre.compound,
        tyreLaps: tyre.laps,
        bestLap,
        bestLapVal: parseLapTime(bestLap),
        lastLap,
        s1: s1.text,
        s1Grade: getGrade(s1, sessionBests.s1, rawLine.pBestsVal?.s1),
        s2: s2.text,
        s2Grade: getGrade(s2, sessionBests.s2, rawLine.pBestsVal?.s2),
        s3: s3.text,
        s3Grade: getGrade(s3, sessionBests.s3, rawLine.pBestsVal?.s3),
        bestS1: rawLine.pBestsText?.s1 || '--',
        bestS2: rawLine.pBestsText?.s2 || '--',
        bestS3: rawLine.pBestsText?.s3 || '--',
        s1Segments: s1.segments,
        s2Segments: s2.segments,
        s3Segments: s3.segments
      };
    })
    .sort((a, b) => a.position - b.position);

  // Final gaps: feed value first. In non-race sessions only, fall back to a
  // best-lap difference (race gaps can't be derived from best laps).
  const sortedLeaderboard = baseLeaderboard.map((row, i, arr) => {
    let gapAhead = row.gapAheadFeed;
    let gapLeader = row.gapLeaderFeed;

    if (!usesRaceGaps && i > 0) {
      const leaderBest = arr[0]?.bestLapVal;
      const aheadBest = arr[i - 1]?.bestLapVal;
      if (!gapAhead) gapAhead = formatGap(row.bestLapVal - aheadBest);
      if (!gapLeader) gapLeader = formatGap(row.bestLapVal - leaderBest);
    }

    return {
      ...row,
      gapAhead: i === 0 ? (gapAhead || '—') : (gapAhead || '--'),
      gapLeader: i === 0 ? '—' : (gapLeader || '--')
    };
  });

  const meetingName = meetingInfo?.Meeting?.OfficialName || meetingInfo?.Meeting?.Name || apiLiveSession?.name;
  const sessionName = meetingInfo?.Name || meetingInfo?.Type || apiLiveSession?.type;
  const headerTitle = meetingName
    ? `${meetingName}${sessionName ? ` · ${sessionName}` : ''}`
    : 'Live Timing Telemetry';
  const flagEmoji = getCountryFlag(meetingInfo?.Meeting?.Country?.Name);

  const latestStatus = getLatestTrackStatus(trackStatusSeries);
  const statusDisplay = TRACK_STATUS_DISPLAY[latestStatus?.TrackStatus] || { label: 'LIVE FEED', color: 'bg-emerald-600 text-white' };

  const windCompass = getWindCompass(weather?.WindDirection);

  return (
    <div className="bg-[#0d101d] text-white font-mono rounded-xl border border-slate-800/80 overflow-hidden shadow-xl selection:bg-slate-700">
      {/* Live Session & Weather Header */}
      <div className="bg-[#131728] border-b border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-sans">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 font-bold text-sm">
            {flagEmoji ? (
              <span className="text-base leading-none">{flagEmoji}</span>
            ) : (
              <span className="w-4 h-3 bg-red-600 inline-block rounded-sm"></span>
            )}
            <span>{headerTitle}</span>
          </div>
          <span className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold ${statusDisplay.color}`}>
            {statusDisplay.label}
          </span>
          {isRace && lapCount?.CurrentLap && (
            <span className="text-slate-300 text-[11px]">
              LAP <span className="font-bold text-slate-100">{lapCount.CurrentLap}</span> / {lapCount.TotalLaps}
            </span>
          )}
        </div>

        <div className="flex items-center gap-4 text-slate-300 text-[11px]">
          <div><span className="text-slate-500 font-semibold">TRC </span><span className="font-bold">{weather?.TrackTemp ? `${weather.TrackTemp}°` : '--'}</span></div>
          <div><span className="text-slate-500 font-semibold">AIR </span><span className="font-bold">{weather?.AirTemp ? `${weather.AirTemp}°` : '--'}</span></div>
          <div><span className="text-slate-500 font-semibold">HUM </span><span className="font-bold">{weather?.Humidity ? `${weather.Humidity}%` : '--'}</span></div>
          <div><span className="text-slate-500 font-semibold">WIND </span><span className="font-bold">{weather?.WindSpeed ? `${weather.WindSpeed} m/s ${windCompass}` : '--'}</span></div>
        </div>
      </div>

      {/* Live Timing Table */}
      <div className="w-full overflow-x-auto p-2">
        {sortedLeaderboard.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-xs font-mono">
            Session is live — waiting for cars to set timing data...
          </div>
        ) : (
          <table className="w-full text-left text-xs border-collapse font-mono">
            <thead>
              <tr className="bg-[#181d30] text-slate-400 text-[10px] uppercase border-b border-slate-800 tracking-wider">
                <th className="py-2 px-2 text-center w-12 text-blue-400">PIT</th>
                <th className="py-2 px-2 w-40">DRIVER ↑</th>
                <th className="py-2 px-2 text-right">GAP AHEAD</th>
                <th className="py-2 px-2 text-center w-16">TYRE ↑</th>
                <th className="py-2 px-2 text-center text-purple-400 font-bold">BEST LAP ↑</th>
                <th className="py-2 px-2 text-right">LEADER</th>
                <th className="py-2 px-2 text-center text-emerald-400 font-bold">LAST LAP ↑</th>
                <th className="py-2 px-2 text-center w-48">MINI SECTORS</th>
                <th className="py-2 px-2 text-center">LAST SECTORS ↑</th>
                <th className="py-2 px-2 text-center">BEST SECTORS ↑</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sortedLeaderboard.map((row, idx) => {
                const badge = getTyreBadge(row.tyreCompound);
                return (
                  <tr key={row.number} className="hover:bg-slate-800/40 transition-colors h-9">
                    <td className="px-2 text-center">
                      {row.inPit && (
                        <span className="bg-pink-600 text-white font-black text-[10px] px-1.5 py-0.5 rounded">
                          PIT
                        </span>
                      )}
                    </td>

                    <td className="px-2 font-bold">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-400 text-[11px] min-w-4 text-right">
                          {idx + 1}
                        </span>
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px] font-black tracking-wide min-w-[34px] text-center"
                          style={{ backgroundColor: row.teamColor, color: '#0a0a0a' }}
                        >
                          {row.tla}
                        </span>
                        <TeamLogo teamName={row.team} color={row.teamColor} />
                        <span className="text-slate-100 tracking-wider text-[11px] truncate">
                          {row.name}
                        </span>
                      </div>
                    </td>

                    <td className="px-2 text-right text-slate-300 font-semibold">
                      {row.gapAhead}
                    </td>

                    <td className="px-2 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <span className="text-slate-400 text-[11px]">{row.tyreLaps}</span>
                        <span className={`w-4 h-4 rounded-full border-2 ${badge.color} font-black text-[9px] flex items-center justify-center`}>
                          {badge.label}
                        </span>
                      </div>
                    </td>

                    <td className="px-2 text-center font-extrabold text-purple-400 bg-purple-950/20">
                      {row.bestLap}
                    </td>

                    <td className="px-2 text-right text-slate-400">
                      {idx === 0 ? 'Leader' : row.gapLeader}
                    </td>

                    <td className="px-2 text-center font-bold text-emerald-400 bg-emerald-950/20">
                      {row.lastLap}
                    </td>

                    <td className="px-2 text-center">
                      <div className="flex items-center justify-center gap-2">
                        {[row.s1Segments, row.s2Segments, row.s3Segments].map((segs, secIdx) => (
                          <div key={secIdx} className="flex gap-0.5">
                            {segs.length > 0 ? (
                              segs.map((seg, sIdx) => {
                                const status = typeof seg === 'object' && seg !== null
                                  ? (seg.Status ?? seg.Value)
                                  : seg;
                                return (
                                  <span
                                    key={sIdx}
                                    className={`h-3.5 w-1 rounded-[1px] ${getSegmentColor(status)}`}
                                  />
                                );
                              })
                            ) : (
                              <span className="text-slate-700 text-[9px]">---</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </td>

                    <td className="px-2 text-center">
                      <div className="flex items-center justify-center gap-2 font-bold">
                        <span className={row.s1Grade === 'purple' ? 'text-purple-400' : row.s1Grade === 'green' ? 'text-emerald-400' : row.s1Grade === 'yellow' ? 'text-yellow-400' : 'text-slate-500'}>
                          {row.s1}
                        </span>
                        <span className={row.s2Grade === 'purple' ? 'text-purple-400' : row.s2Grade === 'green' ? 'text-emerald-400' : row.s2Grade === 'yellow' ? 'text-yellow-400' : 'text-slate-500'}>
                          {row.s2}
                        </span>
                        <span className={row.s3Grade === 'purple' ? 'text-purple-400' : row.s3Grade === 'green' ? 'text-emerald-400' : row.s3Grade === 'yellow' ? 'text-yellow-400' : 'text-slate-500'}>
                          {row.s3}
                        </span>
                      </div>
                    </td>

                    <td className="px-2 text-center text-slate-300 font-bold">
                      <div className="flex items-center justify-center gap-2">
                        <span>{row.bestS1}</span>
                        <span>{row.bestS2}</span>
                        <span>{row.bestS3}</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}