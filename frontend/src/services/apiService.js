const OPENF1_BASE = 'https://api.openf1.org/v1';

import { API_URL } from '../config';

const BACKEND_BASE = `${API_URL}/api`;

// --------------------------------------------------
// Normal backend fetch with retry
// --------------------------------------------------

async function fetchWithRetry(url, options = {}, retries = 3, backoff = 1000) {
  try {
    const response = await fetch(url, options);

    if (response.status === 429 && retries > 0) {
      const retryAfter = response.headers.get('Retry-After');

      const waitTime = retryAfter
        ? Number(retryAfter) * 1000
        : backoff;

      console.warn(`Rate limited. Retrying in ${waitTime}ms`);

      await new Promise(resolve => setTimeout(resolve, waitTime));

      return fetchWithRetry(
        url,
        options,
        retries - 1,
        backoff * 2
      );
    }

    if (!response.ok) {
      throw new Error(
        `API Error: ${response.status} ${response.statusText}`
      );
    }

    return await response.json();

  } catch (error) {
    if (retries > 0) {
      console.error(`Fetch failed: ${error.message}. Retrying...`);

      await new Promise(resolve => setTimeout(resolve, backoff));

      return fetchWithRetry(
        url,
        options,
        retries - 1,
        backoff * 2
      );
    }

    throw error;
  }
}

// --------------------------------------------------
// OpenF1 request queue and cache
// --------------------------------------------------

const openF1Cache = new Map();

const CACHE_DURATION = 10 * 60 * 1000; // 10 minutes
const REQUEST_INTERVAL = 400; // 400ms = 2.5 requests/second

let openF1Queue = Promise.resolve();
let nextOpenF1RequestTime = 0;

// Every OpenF1 request passes through this queue.
function queueOpenF1Request(url) {
  const request = openF1Queue.then(async () => {
    const now = Date.now();

    const waitTime = Math.max(
      0,
      nextOpenF1RequestTime - now
    );

    if (waitTime > 0) {
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }

    // Reserve the next request slot.
    nextOpenF1RequestTime = Date.now() + REQUEST_INTERVAL;

    return fetch(url);
  });

  // Keep the queue alive even if one request fails.
  openF1Queue = request.catch(() => { });

  return request;
}

// OpenF1 request with queue, caching and 429 retry.
async function fetchOpenF1(url, retries = 3) {
  const cached = openF1Cache.get(url);

  // Reuse an identical request that is already in progress.
  if (cached?.promise) {
    return cached.promise;
  }

  // Return cached data if it has not expired.
  if (
    cached &&
    cached.data !== undefined &&
    Date.now() - cached.timestamp < CACHE_DURATION
  ) {
    return cached.data;
  }

  const requestPromise = (async () => {
    let backoff = 1000;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const response = await queueOpenF1Request(url);

        if (response.status === 429) {
          if (attempt === retries) {
            throw new Error('OpenF1 rate limit exceeded. Please try again later.');
          }

          const retryAfter = response.headers.get('Retry-After');

          let waitTime = backoff;

          if (retryAfter) {
            const seconds = Number(retryAfter);

            if (!Number.isNaN(seconds)) {
              waitTime = seconds * 1000;
            } else {
              const retryDate = new Date(retryAfter).getTime();

              if (!Number.isNaN(retryDate)) {
                waitTime = Math.max(1000, retryDate - Date.now());
              }
            }
          }

          console.warn(
            `OpenF1 429 received. Retrying in ${waitTime}ms`
          );

          await new Promise(resolve => setTimeout(resolve, waitTime));

          backoff *= 2;
          continue;
        }

        if (!response.ok) {
          throw new Error(
            `OpenF1 API Error: ${response.status} ${response.statusText}`
          );
        }

        const data = await response.json();

        openF1Cache.set(url, {
          data,
          timestamp: Date.now()
        });

        // Keep cache size under control.
        if (openF1Cache.size > 300) {
          const oldestKey = openF1Cache.keys().next().value;
          openF1Cache.delete(oldestKey);
        }

        return data;

      } catch (error) {
        if (attempt === retries) {
          throw error;
        }

        console.error('OpenF1 request failed:', error.message);

        await new Promise(resolve => setTimeout(resolve, backoff));

        backoff *= 2;
      }
    }
  })();

  // Store the pending promise to prevent duplicate simultaneous requests.
  openF1Cache.set(url, {
    promise: requestPromise,
    timestamp: Date.now()
  });

  try {
    return await requestPromise;
  } catch (error) {
    openF1Cache.delete(url);
    throw error;
  }
}

// --------------------------------------------------
// API service
// --------------------------------------------------

export const apiService = {

  // ----------------------------------------------
  // Backend endpoints
  // ----------------------------------------------

  async getStandings(year = 2026) {
    return fetchWithRetry(
      `${BACKEND_BASE}/standings?year=${year}`
    );
  },

  async getSeasonCalendar(year = 2026) {
    return this.getMeetings(year);
  },

  async getPitStops(round) {
    return fetchWithRetry(
      `${BACKEND_BASE}/pitstops/${round}`
    );
  },

  async getSessionKey(sessionType, date, year = 2026) {
    const sessions = await this.getSessions(year);

    const session = sessions.find(s =>
      s.session_name?.toLowerCase().includes(
        sessionType.toLowerCase()
      ) &&
      (
        date
          ? s.date_start?.startsWith(date)
          : true
      )
    );

    return session ? session.session_key : null;
  },

  // ----------------------------------------------
  // OpenF1 season data
  // ----------------------------------------------

  async getMeetings(year = 2026) {
    return fetchOpenF1(
      `${OPENF1_BASE}/meetings?year=${year}`
    );
  },

  async getSessions(year = 2026, meetingKey = null) {
    const query = new URLSearchParams({
      year: String(year)
    });

    if (meetingKey) {
      query.append('meeting_key', meetingKey);
    }

    return fetchOpenF1(
      `${OPENF1_BASE}/sessions?${query.toString()}`
    );
  },

  // ----------------------------------------------
  // OpenF1 session analytics
  // ----------------------------------------------

  async getDrivers(sessionKey) {
    return fetchOpenF1(
      `${OPENF1_BASE}/drivers?session_key=${sessionKey}`
    );
  },

  async getPositions(sessionKey) {
    return fetchOpenF1(
      `${OPENF1_BASE}/position?session_key=${sessionKey}`
    );
  },

  async getSessionLaps(sessionKey) {
    return fetchOpenF1(
      `${OPENF1_BASE}/laps?session_key=${sessionKey}`
    );
  },

  async getSessionStints(sessionKey) {
    return fetchOpenF1(
      `${OPENF1_BASE}/stints?session_key=${sessionKey}`
    );
  },

  async getDriverTelemetry(sessionKey, driverNumber) {
    return fetchOpenF1(
      `${OPENF1_BASE}/car_data?session_key=${sessionKey}&driver_number=${driverNumber}`
    );
  },

  async getSessionResult(sessionKey) {
    return fetchOpenF1(
      `${OPENF1_BASE}/session_result?session_key=${sessionKey}`
    );
  },

  // ----------------------------------------------
  // Date-range telemetry
  // ----------------------------------------------

  async getCarDataRange(
    sessionKey,
    driverNumber,
    dateStart,
    dateEnd
  ) {
    const url =
      `${OPENF1_BASE}/car_data?session_key=${sessionKey}` +
      `&driver_number=${driverNumber}` +
      `&date>=${encodeURIComponent(dateStart)}` +
      `&date<=${encodeURIComponent(dateEnd)}`;

    return fetchOpenF1(url);
  },

  async getLocationData(
    sessionKey,
    driverNumber,
    dateStart,
    dateEnd
  ) {
    const url =
      `${OPENF1_BASE}/location?session_key=${sessionKey}` +
      `&driver_number=${driverNumber}` +
      `&date>=${encodeURIComponent(dateStart)}` +
      `&date<=${encodeURIComponent(dateEnd)}`;

    return fetchOpenF1(url);
  }

};