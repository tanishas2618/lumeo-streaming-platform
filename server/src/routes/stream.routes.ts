import { Router } from "express";
import * as ctrl from "../controllers/stream.controller";
import { requireAuth } from "../middleware/auth";

const router = Router();
router.use(requireAuth);
router.post("/playback/start", ctrl.startPlayback);
router.post("/playback/heartbeat", ctrl.heartbeatPlayback);
router.post("/playback/release", ctrl.releasePlayback);

// Express answers HEAD requests with the GET handler, which skips the body.
router.get("/movies/:slug", ctrl.streamMovie);
router.get("/episodes/:episodeId", ctrl.streamEpisode);

export default router;
