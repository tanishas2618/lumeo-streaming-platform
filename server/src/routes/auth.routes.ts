import { Router } from "express";
import * as ctrl from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth";
import { authLimiter, sensitiveAuthLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";
import { changePasswordBody, forgotPasswordBody, loginBody, registerBody, resetPasswordBody, verifyEmailBody } from "../validators/auth.validators";

const router = Router();

router.post("/register", authLimiter, validateBody(registerBody), ctrl.register);
router.post("/login", authLimiter, validateBody(loginBody), ctrl.login);
router.post("/forgot-password", sensitiveAuthLimiter, validateBody(forgotPasswordBody), ctrl.forgotPassword);
router.post("/reset-password", sensitiveAuthLimiter, validateBody(resetPasswordBody), ctrl.resetPassword);
router.post("/verify-email", sensitiveAuthLimiter, validateBody(verifyEmailBody), ctrl.verifyEmail);
router.post("/resend-verification", sensitiveAuthLimiter, validateBody(forgotPasswordBody), ctrl.resendVerification);
router.post("/refresh", ctrl.refresh);
router.post("/logout", requireAuth, ctrl.logout);
router.get("/me", requireAuth, ctrl.me);
router.post("/change-password", requireAuth, authLimiter, validateBody(changePasswordBody), ctrl.changePassword);

export default router;
