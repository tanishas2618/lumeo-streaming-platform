import mongoose from "mongoose";
import { connectDB } from "../config/db";
import { Episode } from "../models/Episode";
import { Season } from "../models/Season";
import { Title } from "../models/Title";
import { SEED_TITLES } from "./seed-data";

/** Idempotent: running it twice does not create duplicates. */
export async function seedCatalog(): Promise<number> {
  for (const { id, seasons, ...fields } of SEED_TITLES) {
    const title = await Title.findOneAndUpdate(
      { slug: id },
      // Development only: every movie plays the same sample clip. Real files arrive with the admin upload.
      { ...fields, slug: id, published: true, ...(fields.type === "movie" ? { videoKey: "sample.mp4" } : {}) },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
    for (const s of seasons ?? []) {
      const season = await Season.findOneAndUpdate(
        { title: title._id, number: s.number },
        { title: title._id, number: s.number },
        { upsert: true, returnDocument: "after" },
      );
      for (const ep of s.episodes) {
        await Episode.findOneAndUpdate(
          { season: season._id, number: ep.number },
          { title: title._id, season: season._id, seasonNumber: s.number, number: ep.number, name: ep.title, runtime: ep.runtime, summary: ep.summary, videoKey: "sample.mp4", introStart: 5, introEnd: 15 },
          { upsert: true },
        );
      }
    }
  }
  return SEED_TITLES.length;
}

if (require.main === module) {
  (async () => {
    await connectDB();
    const count = await seedCatalog();
    console.log(`Seeded ${count} titles.`);
    await mongoose.disconnect();
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
