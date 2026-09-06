const BACKEND_BASE = 'http://localhost:5000/api';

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
    return fetchWithRetry(`${BACKEND_BASE}/schedule`);
  },

  async getPitStops(round) {
    return fetchWithRetry(`${BACKEND_BASE}/pitstops/${round}`);
  },

  async getSessionKey(sessionType, date) {
    const query = new URLSearchParams({
      session_type: sessionType,
      date: date || ''
    });
    const data = await fetchWithRetry(`${BACKEND_BASE}/openf1/session-key?${query.toString()}`);
    return typeof data === 'number' ? data : (data.session_key || null);
  },

  async getSessionLaps(sessionKey) {
    return fetchWithRetry(`${BACKEND_BASE}/openf1/laps?session_key=${sessionKey}`);
  },

  async getSessionStints(sessionKey) {
    return fetchWithRetry(`${BACKEND_BASE}/openf1/stints?session_key=${sessionKey}`);
  },

  async getDriverTelemetry(sessionKey, driverNumber) {
    return fetchWithRetry(`${BACKEND_BASE}/openf1/car-data?session_key=${sessionKey}&driver_number=${driverNumber}`);
  },
};
