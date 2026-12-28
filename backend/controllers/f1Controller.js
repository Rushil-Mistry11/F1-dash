// 1. ALWAYS USE HTTPS: Jolpica forces SSL. Using http causes redirects or failures.
const JOLPI_BASE = 'https://api.jolpi.ca/ergast/f1/2026';
const OPENF1_BASE = 'https://api.openf1.org/v1';

// Common headers for API requests to prevent 403/500 errors from some providers
const COMMON_HEADERS = {
  'User-Agent': 'F1-Dashboard-App/1.0',
  'Accept': 'application/json',
};

// Tab 1: Fetch Standings using Jolpi Ergast Mirror API
// Tab 1: Fetch standings for the selected season using Jolpica API.
export const getStandings = async (req, res) => {
  try {
    const year = Number(req.query.year || 2026);
    const currentYear = new Date().getFullYear();

    // Validate requested season.
    if (
      !Number.isInteger(year) ||
      year < 1950 ||
      year > currentYear
    ) {
      return res.status(400).json({
        error: 'Invalid season year.'
      });
    }

    // Change only the season portion of the existing URL.
    const seasonBase = JOLPI_BASE.replace(
      '/2026',
      `/${year}`
    );

    const [driversRes, constructorsRes] = await Promise.all([
      fetch(
        `${seasonBase}/driverstandings.json`,
        { headers: COMMON_HEADERS }
      ),

      fetch(
        `${seasonBase}/constructorstandings.json`,
        { headers: COMMON_HEADERS }
      )
    ]);

    if (!driversRes.ok || !constructorsRes.ok) {
      throw new Error(
        `Failed to retrieve ${year} standings. ` +
        `Drivers: ${driversRes.status}, ` +
        `Constructors: ${constructorsRes.status}`
      );
    }

    const driversData = await driversRes.json();
    const constructorsData = await constructorsRes.json();

    const driverEntries =
      driversData?.MRData?.StandingsTable?.StandingsLists?.[0]
        ?.DriverStandings || [];

    const constructorEntries =
      constructorsData?.MRData?.StandingsTable?.StandingsLists?.[0]
        ?.ConstructorStandings || [];

    const driverStandings = driverEntries.map(entry => ({
      position: entry.position,
      points: entry.points,
      wins: entry.wins,

      driverName:
        `${entry.Driver.givenName} ${entry.Driver.familyName}`,

      code: entry.Driver.code,
      driverNumber: entry.Driver.permanentNumber,

      teamName: entry.Constructors?.[0]?.name || 'Independent'
    }));

    const constructorStandings = constructorEntries.map(entry => ({
      position: entry.position,
      points: entry.points,
      wins: entry.wins,
      teamName: entry.Constructor.name,
      nationality: entry.Constructor.nationality
    }));

    res.json({
      year,
      drivers: driverStandings,
      constructors: constructorStandings
    });

  } catch (error) {
    console.error('Error in getStandings:', error);

    res.status(500).json({
      error: error.message
    });
  }
};

// Tab 2: Get complete multi-session F1 schedule utilizing purely Jolpica
export const getSchedule = async (req, res) => {
  try {
    const response = await fetch(`${JOLPI_BASE}.json`, { headers: COMMON_HEADERS });
    if (!response.ok) throw new Error(`Could not collect Jolpica calendar data. Status: ${response.status}`);
    const data = await response.json();

    const races = data.MRData.RaceTable.Races || [];

    const structuralSchedule = races.map(race => {
      const parsedSessions = [];

      // Add Qualifying
      if (race.Qualifying) {
        parsedSessions.push({
          type: 'qualifying',
          name: 'Qualifying Session',
          utc_datetime: `${race.Qualifying.date}T${race.Qualifying.time}`
        });
      }

      // Add Sprint if available
      if (race.Sprint) {
        parsedSessions.push({
          type: 'sprint',
          name: 'Sprint Race',
          utc_datetime: `${race.Sprint.date}T${race.Sprint.time}`
        });
      }

      // Add Main Grand Prix Race
      parsedSessions.push({
        type: 'race',
        name: 'Grand Prix Race',
        utc_datetime: `${race.date}T${race.time}`
      });

      return {
        round: race.round,
        raceName: race.raceName,
        circuitName: race.Circuit.circuitName,
        locality: race.Circuit.Location.locality,
        country: race.Circuit.Location.country,
        sessions: parsedSessions
      };
    });

    res.json(structuralSchedule);
  } catch (error) {
    console.error('Error in getSchedule:', error);
    res.status(500).json({ error: error.message });
  }
};

// Details Modal: Dynamic Results Extractor via Jolpi REST patterns
export const getSessionResults = async (req, res) => {
  try {
    const { round } = req.params;
    const type = (req.query.type || '').toLowerCase(); // 'qualifying', 'sprint', or 'race'

    let endpointUrl = `${JOLPI_BASE}/${round}/results.json`;

    if (type === 'qualifying') {
      endpointUrl = `${JOLPI_BASE}/${round}/qualifying.json`;
    } else if (type === 'sprint') {
      endpointUrl = `${JOLPI_BASE}/${round}/sprint.json`;
    }

    const jolpiRes = await fetch(endpointUrl, { headers: COMMON_HEADERS });
    if (!jolpiRes.ok) throw new Error(`Data fetch failed on Jolpica servers with status: ${jolpiRes.status}`);
    const jolpiData = await jolpiRes.json();

    const targetRace = jolpiData.MRData.RaceTable.Races[0];
    if (!targetRace) {
      return res.json({ type, data: [] });
    }

    const coreResultsArray = targetRace.Results || targetRace.QualifyingResults || targetRace.SprintResults || [];

    const normalizedData = coreResultsArray.map(entry => {
      const driverObj = entry.Driver || {};
      const constructorObj = entry.Constructor || {};

      if (type === 'qualifying') {
        return {
          position: parseInt(entry.position) || null,
          driver_number: entry.number,
          driver_name: `${driverObj.givenName || ''} ${driverObj.familyName || ''}`.trim() || entry.driverId,
          team_name: constructorObj.name || '--',
          q1: entry.Q1 || '--',
          q2: entry.Q2 || '--',
          q3: entry.Q3 || '--',
        };
      } else {
        return {
          position: parseInt(entry.position) || null,
          driver_number: entry.number,
          driver_name: `${driverObj.givenName || ''} ${driverObj.familyName || ''}`.trim() || entry.driverId,
          team_name: constructorObj.name || '--',
          number_of_laps: entry.laps || '--',
          total_time: entry.Time?.time || '--',
          status: entry.status || 'Finished',
          points: entry.points || '0'
        };
      }
    });

    res.json({ type, data: normalizedData });

  } catch (error) {
    console.error("Error in getSessionResults:", error);
    res.status(500).json({ error: error.message });
  }
};

// New: Check if a specific session is currently live
export const getSessionStatus = async (req, res) => {
  try {
    const { round, type } = req.query;
    const response = await fetch(`${JOLPI_BASE}.json`, { headers: COMMON_HEADERS });
    if (!response.ok) throw new Error(`Could not collect Jolpica calendar data. Status: ${response.status}`);
    const data = await response.json();
    const races = data.MRData.RaceTable.Races || [];
    const race = races.find(r => r.round === parseInt(round));

    if (!race) {
      return res.json({ isLive: false, error: 'Race not found' });
    }

    let sessionTime = null;
    if (type === 'qualifying' && race.Qualifying) sessionTime = `${race.Qualifying.date}T${race.Qualifying.time}Z`;
    else if (type === 'sprint' && race.Sprint) sessionTime = `${race.Sprint.date}T${race.Sprint.time}Z`;
    else if (type === 'race') sessionTime = `${race.date}T${race.time}Z`;

    if (!sessionTime) {
      return res.json({ isLive: false, error: 'Session not found' });
    }

    const startTime = new Date(sessionTime);
    const currentTime = new Date();
    const endTime = new Date(startTime.getTime() + 3 * 60 * 60 * 1000);
    const isLive = currentTime >= startTime && currentTime <= endTime;

    res.json({ isLive, startTime, endTime });
  } catch (error) {
    console.error('Error in getSessionStatus:', error);
    res.status(500).json({ error: error.message });
  }
};

// New: Discover the currently live session across all rounds
export const getCurrentLiveSession = async (req, res) => {
  try {
    const response = await fetch(`${JOLPI_BASE}.json`, { headers: COMMON_HEADERS });
    if (!response.ok) throw new Error(`Could not collect Jolpica calendar data. Status: ${response.status}`);
    const data = await response.json();
    const races = data.MRData.RaceTable.Races || [];

    const currentTime = new Date();

    for (const race of races) {
      const round = race.round;

      if (race.Qualifying) {
        const start = new Date(`${race.Qualifying.date}T${race.Qualifying.time}Z`);
        const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
        if (currentTime >= start && currentTime <= end) {
          return res.json({ isLive: true, round, type: 'qualifying', name: 'Qualifying Session' });
        }
      }

      if (race.Sprint) {
        const start = new Date(`${race.Sprint.date}T${race.Sprint.time}Z`);
        const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
        if (currentTime >= start && currentTime <= end) {
          return res.json({ isLive: true, round, type: 'sprint', name: 'Sprint Race' });
        }
      }

      const raceStart = new Date(`${race.date}T${race.time}Z`);
      const raceEnd = new Date(raceStart.getTime() + 3 * 60 * 60 * 1000);
      if (currentTime >= raceStart && currentTime <= raceEnd) {
        return res.json({ isLive: true, round, type: 'race', name: 'Grand Prix Race' });
      }
    }

    res.json({ isLive: false, session: null });
  } catch (error) {
    console.error("Error in getCurrentLiveSession:", error);
    res.status(500).json({ error: error.message });
  }
};

// --- OPENF1 INTEGRATIONS ---

export const getOpenF1SessionKey = async (req, res) => {
  try {
    const { session_type, date } = req.query;
    if (!session_type) {
      return res.status(400).json({ error: 'session_type query parameter is required' });
    }

    const url = `${OPENF1_BASE}/sessions?year=2026`;
    const response = await fetch(url, { headers: COMMON_HEADERS });
    if (!response.ok) throw new Error(`OpenF1 API Error: ${response.status}`);
    const sessions = await response.json();

    // Filter by session type (e.g., 'Practice', 'Qualifying', 'Race')
    // and match date if provided
    const matchedSession = sessions.find(s => {
      const typeMatch = s.session_type.toLowerCase() === session_type.toLowerCase();
      if (!date) return typeMatch;

      // Compare dates (YYYY-MM-DD)
      const sessionDate = s.date_start.split('T')[0];
      const targetDate = date.split('T')[0];
      return typeMatch && sessionDate === targetDate;
    });

    if (!matchedSession) {
      return res.json({ error: `No session key found for ${session_type} on ${date || 'any date'}` });
    }

    res.json(matchedSession.session_key);
  } catch (error) {
    console.error('Error in getOpenF1SessionKey:', error);
    res.status(500).json({ error: error.message });
  }
};

export const getOpenF1Laps = async (req, res) => {
  try {
    const { session_key } = req.query;
    if (!session_key) {
      return res.status(400).json({ error: 'session_key query parameter is required' });
    }
    const url = `${OPENF1_BASE}/laps?session_key=${session_key}`;
    const response = await fetch(url, { headers: COMMON_HEADERS });
    if (!response.ok) throw new Error(`OpenF1 API Error: ${response.status}`);
    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error in getOpenF1Laps:', error);
    res.status(500).json({ error: error.message });
  }
};

export const getOpenF1Stints = async (req, res) => {
  try {
    const { session_key } = req.query;
    if (!session_key) {
      return res.status(400).json({ error: 'session_key query parameter is required' });
    }
    const url = `${OPENF1_BASE}/stints?session_key=${session_key}`;
    const response = await fetch(url, { headers: COMMON_HEADERS });
    if (!response.ok) throw new Error(`OpenF1 API Error: ${response.status}`);
    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error in getOpenF1Stints:', error);
    res.status(500).json({ error: error.message });
  }
};

export const getOpenF1CarData = async (req, res) => {
  try {
    const { session_key, driver_number } = req.query;
    if (!session_key || !driver_number) {
      return res.status(400).json({ error: 'session_key and driver_number query parameters are required' });
    }
    const url = `${OPENF1_BASE}/car_data?session_key=${session_key}&driver_number=${driver_number}`;
    const response = await fetch(url, { headers: COMMON_HEADERS });
    if (!response.ok) throw new Error(`OpenF1 API Error: ${response.status}`);
    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error in getOpenF1CarData:', error);
    res.status(500).json({ error: error.message });
  }
};

// --- ADDITIONAL JOLPICA ENDPOINTS ---

export const getPitStops = async (req, res) => {
  try {
    const { round } = req.params;
    const response = await fetch(`${JOLPI_BASE}/${round}/pitstops.json`, { headers: COMMON_HEADERS });
    if (!response.ok) throw new Error(`Pit stop data not found. Status: ${response.status}`);
    const data = await response.json();

    const pitStops = data.MRData.RaceTable.Races[0]?.PitStops || [];
    res.json(pitStops.map(ps => ({
      stop: ps.stop,
      duration: ps.duration
    })));
  } catch (error) {
    console.error('Error in getPitStops:', error);
    res.status(500).json({ error: error.message });
  }
};
