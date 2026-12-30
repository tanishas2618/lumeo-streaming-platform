import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Invalid id");

export const watchlistQuery = z.object({
  profileId: objectId,
});

export const addWatchlistBody = z.object({
  profileId: objectId,
  titleId: objectId,
});
