import { Router } from 'express';
import { getStandings, getSchedule, getSessionResults, getSessionStatus, getCurrentLiveSession } from '../controllers/f1Controller.js';

const router = Router();

router.get('/standings', getStandings);
router.get('/schedule', getSchedule);
router.get('/status', getSessionStatus);
router.get('/current-live-session', getCurrentLiveSession);

// Changed from /results/:sessionKey to /results/:round to cleanly align with req.params.round
router.get('/results/:round', getSessionResults);

export { router as apiRouter };
