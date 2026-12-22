import { Router } from "express";
import * as ctrl from "../controllers/session.controller";
import { requireAuth } from "../middleware/auth";

const router = Router();
router.use(requireAuth);

router.get("/", ctrl.list);
router.post("/revoke-others", ctrl.revokeOthers);
router.post("/revoke-all", ctrl.revokeAll);
router.delete("/:id", ctrl.revoke);

export default router;
