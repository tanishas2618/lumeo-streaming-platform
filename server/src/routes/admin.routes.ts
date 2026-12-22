import { Router, type Request, type RequestHandler } from "express";
import { requireAuth } from "../middleware/auth";
import { User } from "../models/User";
import { AppError } from "../utils/AppError";
import * as v from "../validators/admin.validators";
import * as svc from "../services/admin.service";
import * as content from "../services/admin-content.service";
import { uploadImage, uploadVideo } from "../services/upload";

/** Checks the database on every request, so removing someone's admin role takes effect at once. */
const requireAdmin: RequestHandler = async (req, _res, next) => {
  const user = await User.findById(req.auth!.userId, "role email");
  if (user?.role !== "admin") throw new AppError(403, "Admin access required");
  (req as Request & { admin: svc.Actor }).admin = { id: user.id, email: user.email, ip: req.ip };
  next();
};
const me = (req: Request) => (req as Request & { admin: Parameters<typeof svc.audit>[0] }).admin;

const router = Router();
router.use(requireAuth, requireAdmin);
router.get("/stats", async (_req, res) => void res.json(await svc.stats()));
router.get("/users", async (req, res) => void res.json(await svc.listUsers(v.usersQuery.parse(req.query))));
router.patch("/users/:id/role", async (req, res) => void res.json({ user: await svc.setRole(me(req), String(req.params.id), v.roleBody.parse(req.body).role) }));
router.get("/titles", async (req, res) => void res.json(await svc.listTitles(v.titlesQuery.parse(req.query))));
router.post("/titles", async (req, res) => void res.status(201).json({ title: await svc.createTitle(me(req), v.titleBody.parse(req.body)) }));
router.patch("/titles/:id", async (req, res) => void res.json({ title: await svc.updateTitle(me(req), String(req.params.id), v.titlePatch.parse(req.body)) }));
router.post("/titles/bulk", async (req, res) => {
  const b = v.bulkBody.parse(req.body);
  res.json(await svc.bulkTitles(me(req), b.ids, b.action));
});
const id = (req: Request) => String(req.params.id);
router.post("/titles/:id/video", uploadVideo, async (req, res) => void res.json({ title: await content.uploadTitleVideo(me(req), id(req), req.file) }));
router.post("/titles/:id/poster", uploadImage, async (req, res) => void res.json({ title: await content.uploadTitleImage(me(req), id(req), "poster", req.file) }));
router.post("/titles/:id/backdrop", uploadImage, async (req, res) => void res.json({ title: await content.uploadTitleImage(me(req), id(req), "backdrop", req.file) }));
router.get("/titles/:id", async (req, res) => void res.json({ title: await content.getTitle(id(req)) }));
router.get("/titles/:id/seasons", async (req, res) => void res.json({ seasons: await content.listSeasons(id(req)) }));
router.post("/titles/:id/seasons", async (req, res) => void res.status(201).json({ season: await content.addSeason(me(req), id(req), v.seasonBody.parse(req.body).number) }));
router.delete("/seasons/:id", async (req, res) => void (await content.deleteSeason(me(req), id(req)), res.status(204).end()));
router.post("/seasons/:id/episodes", async (req, res) => void res.status(201).json({ episode: await content.addEpisode(me(req), id(req), v.episodeBody.parse(req.body)) }));
router.patch("/episodes/:id", async (req, res) => void res.json({ episode: await content.updateEpisode(me(req), id(req), v.episodePatch.parse(req.body)) }));
router.delete("/episodes/:id", async (req, res) => void (await content.deleteEpisode(me(req), id(req)), res.status(204).end()));
router.post("/episodes/:id/video", uploadVideo, async (req, res) => void res.json({ episode: await content.uploadEpisodeVideo(me(req), id(req), req.file) }));
router.get("/payments", async (req, res) => void res.json(await svc.listPayments(v.paymentsQuery.parse(req.query))));
router.get("/logins", async (req, res) => void res.json(await svc.listLogins(v.loginsQuery.parse(req.query))));
router.get("/audit", async (req, res) => void res.json(await svc.listAudit(v.auditQuery.parse(req.query))));
router.get("/export/:kind", async (req, res) => {
  const kind = String(req.params.kind);
  if (!["users", "payments", "titles", "logins"].includes(kind)) throw new AppError(404, "Unknown export");
  res.type("text/csv").attachment(`${kind}.csv`).send(await svc.exportCsv(me(req), kind as "users"));
});
export default router;
