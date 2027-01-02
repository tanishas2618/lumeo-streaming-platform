import { Router } from "express";
import { z } from "zod";
import { billingLimiter } from "../middleware/rateLimit";
import { requireAuth } from "../middleware/auth";
import * as svc from "../services/billing.service";
import { PLANS, PLAN_IDS } from "../services/plans";

const router = Router();
const plan = z.object({ plan: z.enum(PLAN_IDS as [string, ...string[]]) });
const verify = z.object({ orderId: z.string().min(1).max(100), paymentId: z.string().min(1).max(100), signature: z.string().min(1).max(200) });
const mockComplete = z.object({ orderId: z.string().min(1), outcome: z.enum(["success", "failure"]) });

router.get("/plans", (_req, res) => void res.json({ plans: Object.values(PLANS) }));
router.use(requireAuth);
router.get("/", async (req, res) => void res.json(await svc.getBilling(req.auth!.userId)));
router.get("/checkout-status", async (req, res) => void res.json(await svc.checkoutStatus(req.auth!.userId, z.string().min(1).max(200).parse(req.query.orderId))));
router.get("/payments", async (req, res) => void res.json({ items: await svc.history(req.auth!.userId) }));
router.post("/checkout", billingLimiter, async (req, res) => void res.json(await svc.createCheckout(req.auth!.userId, plan.parse(req.body).plan as never)));
router.post("/verify", billingLimiter, async (req, res) => void res.json(await svc.verifyPayment(req.auth!.userId, verify.parse(req.body))));
router.post("/mock-complete", billingLimiter, async (req, res) => {
  const input = mockComplete.parse(req.body);
  res.json(await svc.completeMockPayment(req.auth!.userId, input.orderId, input.outcome));
});
router.post("/downgrade", async (req, res) => void res.json(await svc.scheduleDowngrade(req.auth!.userId, plan.parse(req.body).plan as never)));
router.post("/cancel", async (req, res) => void res.json(await svc.cancel(req.auth!.userId)));
export default router;
