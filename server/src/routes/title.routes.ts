import { Router } from "express";
import * as ctrl from "../controllers/title.controller";
import { validateQuery } from "../middleware/validate";
import { listTitlesQuery } from "../validators/title.validators";

const router = Router();

// Fixed paths must come before "/:slug".
router.get("/", validateQuery(listTitlesQuery), ctrl.list);
router.get("/featured", ctrl.featured);
router.get("/genres", ctrl.genres);
router.get("/:slug", ctrl.detail);

export default router;
