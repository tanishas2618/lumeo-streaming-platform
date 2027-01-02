import { Router } from "express";
import * as ctrl from "../controllers/progress.controller";
import { requireAuth } from "../middleware/auth";
import { requireSubscription } from "../middleware/subscription";
import { validateBody, validateQuery } from "../middleware/validate";
import { getProgressQuery, profileQuery, saveProgressBody } from "../validators/progress.validators";

export const progressRouter = Router();
progressRouter.use(requireAuth, requireSubscription);
// POST (not PUT) so the browser can also send it with fetch keepalive when a tab closes.
progressRouter.post("/", validateBody(saveProgressBody), ctrl.save);
progressRouter.get("/", validateQuery(getProgressQuery), ctrl.get);
progressRouter.get("/title/:slug", validateQuery(profileQuery), ctrl.forTitle);

export const continueRouter = Router();
continueRouter.use(requireAuth, requireSubscription);
continueRouter.get("/", validateQuery(profileQuery), ctrl.continueList);
continueRouter.delete("/:titleId", validateQuery(profileQuery), ctrl.continueRemove);
