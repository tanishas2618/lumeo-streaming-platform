import { Router } from "express";
import * as ctrl from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth";
import { authLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";
import { changePasswordBody, loginBody, registerBody } from "../validators/auth.validators";

const router = Router();

router.post("/register", authLimiter, validateBody(registerBody), ctrl.register);
router.post("/login", authLimiter, validateBody(loginBody), ctrl.login);
router.post("/refresh", ctrl.refresh);
router.post("/logout", requireAuth, ctrl.logout);
router.get("/me", requireAuth, ctrl.me);
router.post("/change-password", requireAuth, authLimiter, validateBody(changePasswordBody), ctrl.changePassword);

export default router;
