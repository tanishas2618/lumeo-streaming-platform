import { Router } from "express";
import * as ctrl from "../controllers/watchlist.controller";
import { requireAuth } from "../middleware/auth";
import { requireSubscription } from "../middleware/subscription";
import { validateBody, validateQuery } from "../middleware/validate";
import { addWatchlistBody, watchlistQuery } from "../validators/watchlist.validators";

const router = Router();

router.use(requireAuth, requireSubscription);

router.get("/", validateQuery(watchlistQuery), ctrl.list);
router.post("/", validateBody(addWatchlistBody), ctrl.add);
router.delete("/:titleId", validateQuery(watchlistQuery), ctrl.remove);

export default router;
