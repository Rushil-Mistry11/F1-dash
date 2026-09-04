// 1. ALWAYS USE HTTPS: Jolpica forces SSL. Using http causes redirects or failures.
const JOLPI_BASE = 'https://api.jolpi.ca/ergast/f1/2026';

// Tab 1: Fetch Standings using Jolpi Ergast Mirror API
export const getStandings = async (req, res) => {
  try {
    const [driversRes, constructorsRes] = await Promise.all([
      fetch(`${JOLPI_BASE}/driverstandings.json`),
      fetch(`${JOLPI_BASE}/constructorstandings.json`)
    ]);

    if (!driversRes.ok || !constructorsRes.ok) {
      throw new Error('Failed to retrieve accurate standings from Jolpi API registries.');
    }

    const driversData = await driversRes.json();
    const constructorsData = await constructorsRes.json();

    const driverStandings = driversData.MRData.StandingsTable.StandingsLists[0]?.DriverStandings.map(entry => ({
      position: entry.position,
      points: entry.points,
      wins: entry.wins,
      driverName: `${entry.Driver.givenName} ${entry.Driver.familyName}`,
      code: entry.Driver.code,
      driverNumber: entry.Driver.permanentNumber,
      teamName: entry.Constructors[0]?.name || 'Independent'
    })) || [];

    const constructorStandings = constructorsData.MRData.StandingsTable.StandingsLists[0]?.ConstructorStandings.map(entry => ({
      position: entry.position,
      points: entry.points,
      wins: entry.wins,
      teamName: entry.Constructor.name,
      nationality: entry.Constructor.nationality
    })) || [];

    res.json({ drivers: driverStandings, constructors: constructorStandings });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Tab 2: Get complete multi-session F1 schedule utilizing purely Jolpica
export const getSchedule = async (req, res) => {
  try {
    const response = await fetch(`${JOLPI_BASE}.json`);
    if (!response.ok) throw new Error('Could not collect Jolpica calendar data');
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
    res.status(500).json({ error: error.message });
  }
};

// Details Modal: Dynamic Results Extractor via Jolpi REST patterns
export const getSessionResults = async (req, res) => {
  try {
    const { round } = req.params;
    const type = (req.query.type || '').toLowerCase(); // 'qualifying', 'sprint', or 'race'

    // Fix: Dynamically swap the ending segment of the URL depending on the session type
    let endpointUrl = `${JOLPI_BASE}/${round}/results.json`; // defaults to race

    if (type === 'qualifying') {
      endpointUrl = `${JOLPI_BASE}/${round}/qualifying.json`;
    } else if (type === 'sprint') {
      endpointUrl = `${JOLPI_BASE}/${round}/sprint.json`;
    }

    const jolpiRes = await fetch(endpointUrl);
    if (!jolpiRes.ok) throw new Error(`Data fetch failed on Jolpica servers with status: ${jolpiRes.status}`);
    const jolpiData = await jolpiRes.json();

    const targetRace = jolpiData.MRData.RaceTable.Races[0];
    if (!targetRace) {
      return res.json({ type, data: [] });
    }

    // Fallback safely to extract results matching the JSON schema mapping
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
    console.error("Error in getSessionResults:", error); // Logs the backend context out to terminal
    res.status(500).json({ error: error.message });
  }
};

// New: Check if a specific session is currently live
export const getSessionStatus = async (req, res) => {
  try {
    const { round, type } = req.query;

    // Fetch schedule to get the session time for this round
    const response = await fetch(`${JOLPI_BASE}.json`);
    if (!response.ok) throw new Error('Could not collect Jolpica calendar data');
    const data = await response.json();
    const races = data.MRData.RaceTable.Races || [];
    const race = races.find(r => r.round === parseInt(round));

    if (!race) {
      return res.json({ isLive: false, error: 'Race not found' });
    }

    // Find the specific session in the race
    let sessionTime = null;
    if (type === 'qualifying' && race.Qualifying) sessionTime = `${race.Qualifying.date}T${race.Qualifying.time}Z`;
    else if (type === 'sprint' && race.Sprint) sessionTime = `${race.Sprint.date}T${race.Sprint.time}Z`;
    else if (type === 'race') sessionTime = `${race.date}T${race.time}Z`;

    if (!sessionTime) {
      return res.json({ isLive: false, error: 'Session not found' });
    }

    const startTime = new Date(sessionTime);
    const currentTime = new Date();

    // Consider "Live" if current time is between start and start + 3 hours (rough estimate for F1 session)
    const endTime = new Date(startTime.getTime() + 3 * 60 * 60 * 1000);
    const isLive = currentTime >= startTime && currentTime <= endTime;

    res.json({ isLive, startTime, endTime });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// New: Discover the currently live session across all rounds
export const getCurrentLiveSession = async (req, res) => {
  try {
    const response = await fetch(`${JOLPI_BASE}.json`);
    if (!response.ok) throw new Error('Could not collect Jolpica calendar data');
    const data = await response.json();
    const races = data.MRData.RaceTable.Races || [];

    const currentTime = new Date();

    for (const race of races) {
      const round = race.round;

      // Check Qualifying
      if (race.Qualifying) {
        const start = new Date(`${race.Qualifying.date}T${race.Qualifying.time}Z`);
        const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
        if (currentTime >= start && currentTime <= end) {
          return res.json({ isLive: true, round, type: 'qualifying', name: 'Qualifying Session' });
        }
      }

      // Check Sprint
      if (race.Sprint) {
        const start = new Date(`${race.Sprint.date}T${race.Sprint.time}Z`);
        const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
        if (currentTime >= start && currentTime <= end) {
          return res.json({ isLive: true, round, type: 'sprint', name: 'Sprint Race' });
        }
      }

      // Check Race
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
