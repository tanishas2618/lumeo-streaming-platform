import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Invalid id");
const kind = z.enum(["movie", "episode"]);

export const saveProgressBody = z.object({
  profileId: objectId,
  kind,
  contentId: z.string().trim().min(1).max(100),
  positionSec: z.number().finite().min(0),
  durationSec: z.number().finite().positive().max(86_400),
  clientTs: z.number().int().positive(),
});

export const getProgressQuery = z.object({ profileId: objectId, kind, contentId: z.string().trim().min(1).max(100) });
export const profileQuery = z.object({ profileId: objectId });
