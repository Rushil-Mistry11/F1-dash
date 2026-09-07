const BACKEND_BASE = 'http://localhost:5000/api';
const OPENF1_BASE = 'https://api.openf1.org/v1';

/**
 * Wrapper for fetch that handles 429 Rate Limiting
 */
async function fetchWithRetry(url, options = {}, retries = 3, backoff = 1000) {
  try {
    const response = await fetch(url, options);

    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : backoff;

      if (retries > 0) {
        console.warn(`Rate limited (429). Retrying in ${waitTime}ms... (${retries} retries left)`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        return fetchWithRetry(url, options, retries - 1, backoff * 2);
      }
    }

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    if (retries > 0) {
      console.error(`Fetch failed: ${error.message}. Retrying...`);
      await new Promise(resolve => setTimeout(resolve, backoff));
      return fetchWithRetry(url, options, retries - 1, backoff * 2);
    }
    throw error;
  }
}

export const apiService = {
  // --- BACKEND PROXY ENDPOINTS ---

  async getStandings() {
    return fetchWithRetry(`${BACKEND_BASE}/standings`);
  },

  async getSeasonCalendar() {
    return this.getMeetings(2026);
  },

  async getPitStops(round) {
    return fetchWithRetry(`${BACKEND_BASE}/pitstops/${round}`);
  },

  async getSessionKey(sessionType, date) {
    const sessions = await this.getSessions(2026);
    const session = sessions.find(s =>
      (s.session_name?.toLowerCase().includes(sessionType.toLowerCase())) &&
      (date ? s.utc_datetime?.startsWith(date) : true)
    );
    return session ? session.session_key : null;
  },

  async getMeetings(year = 2026) {
    return fetchWithRetry(`${OPENF1_BASE}/meetings?year=${year}`);
  },

  async getSessions(year, meetingKey = null) {
    const query = new URLSearchParams({ year });
    if (meetingKey) query.append('meeting_key', meetingKey);
    return fetchWithRetry(`${OPENF1_BASE}/sessions?${query.toString()}`);
  },

  async getDrivers(sessionKey) {
    return fetchWithRetry(`${OPENF1_BASE}/drivers?session_key=${sessionKey}`);
  },

  async getPositions(sessionKey) {
    return fetchWithRetry(`${OPENF1_BASE}/position?session_key=${sessionKey}`);
  },

  async getSessionLaps(sessionKey) {
    return fetchWithRetry(`${OPENF1_BASE}/laps?session_key=${sessionKey}`);
  },

  async getSessionStints(sessionKey) {
    return fetchWithRetry(`${OPENF1_BASE}/stints?session_key=${sessionKey}`);
  },

  async getDriverTelemetry(sessionKey, driverNumber) {
    return fetchWithRetry(`${OPENF1_BASE}/car_data?session_key=${sessionKey}&driver_number=${driverNumber}`);
  },
};
