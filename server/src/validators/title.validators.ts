import { z } from "zod";

export const listTitlesQuery = z.object({
  kids: z.enum(["1"]).optional(),
  type: z.enum(["movie", "series"]).optional(),
  genre: z.string().trim().min(1).max(40).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
