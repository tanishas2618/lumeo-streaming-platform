import { Router } from "express";
import * as ctrl from "../controllers/profile.controller";
import { requireAuth } from "../middleware/auth";
import { requireSubscription } from "../middleware/subscription";
import { parentPinLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";
import {
  createProfileBody,
  updateProfileBody,
  setParentPinBody,
  selectProfileBody,
} from "../validators/profile.validators";

const router = Router();

router.use(requireAuth, requireSubscription);

router.get("/", ctrl.list);
router.post("/", validateBody(createProfileBody), ctrl.create);
router.put(
  "/parent-pin",
  validateBody(setParentPinBody),
  ctrl.setParentPin,
);
router.post(
  "/:id/select",
  parentPinLimiter,
  validateBody(selectProfileBody),
  ctrl.select,
);
router.patch("/:id", validateBody(updateProfileBody), ctrl.update);
router.delete("/:id", ctrl.remove);

export default router;
