import { Router } from "express";
import { z } from "zod";
import { FEEDBACK_TYPES } from "../models/Feedback";
import { requireAuth } from "../middleware/auth";
import { requireSubscription } from "../middleware/subscription";
import * as svc from "../services/recommendation.service";

const router = Router();
router.use(requireAuth, requireSubscription);
const q = z.object({ profileId: z.string(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) });
const fb = z.object({ profileId: z.string(), titleId: z.string(), type: z.enum(FEEDBACK_TYPES) });

router.get("/", async (req, res) => {
  const p = q.parse(req.query);
  res.json(await svc.recommend(req.auth!.userId, p.profileId, p.page, p.limit));
});
router.get("/similar/:titleId", async (req, res) => {
  const p = z.object({
    profileId: z.string().min(1),
    limit: z.coerce.number().int().min(1).max(20).default(12),
  }).parse(req.query);

  res.json(
    await svc.similarTitles(
      req.auth!.userId,
      p.profileId,
      req.params.titleId,
      p.limit,
    ),
  );
});
router.post("/feedback", async (req, res) => {
  const b = fb.parse(req.body);
  res.json(await svc.giveFeedback(req.auth!.userId, b.profileId, b.titleId, b.type));
});
export default router;
