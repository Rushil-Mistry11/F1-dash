import { Router } from 'express';
import {
  getStandings,
  getSchedule,
  getSessionResults,
  getSessionStatus,
  getCurrentLiveSession,
  getOpenF1SessionKey,
  getOpenF1Laps,
  getOpenF1Stints,
  getOpenF1CarData,
  getPitStops
} from '../controllers/f1Controller.js';

const router = Router();

router.get('/standings', getStandings);
router.get('/schedule', getSchedule);
router.get('/status', getSessionStatus);
router.get('/current-live-session', getCurrentLiveSession);

// Details Modal
router.get('/results/:round', getSessionResults);
router.get('/pitstops/:round', getPitStops);

// OpenF1 Analytics
router.get('/openf1/session-key', getOpenF1SessionKey);
router.get('/openf1/laps', getOpenF1Laps);
router.get('/openf1/stints', getOpenF1Stints);
router.get('/openf1/car-data', getOpenF1CarData);

export { router as apiRouter };
