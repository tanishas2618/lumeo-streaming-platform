
import mongoose from "mongoose";
import { Title } from "../models/Title";
import { Season } from "../models/Season";
import { Episode } from "../models/Episode";
import { SEED_TITLES } from "./seed-data";

const artwork: Record<string, { poster: string; backdrop: string }> = {
  "the-last-lighthouse": {
    poster: "c3f261250ad70260f3447f893b91d77f.png",
    backdrop: "994055853fa48abcd12803e3f65d95f4.png",
  },
  "monsoon-circuit": {
    poster: "75c4c72320590ada172f8a157a567601.png",
    backdrop: "a3596a6587d4fec626dbdd47ea48b771.png",
  },
  "paper-moons": {
    poster: "dd05677271bdd942c1893793053d2865.png",
    backdrop: "15272eb1f19186d03897e7687a38a2ff.png",
  },
  "hollow-ridge": {
    poster: "4a4d765952ac03657b7868b3a559496a.png",
    backdrop: "88fd97140e8fb66c5d2b2a96b028fc05.png",
  },
  "saffron-street": {
    poster: "5401562ed726fed724ef29bf7de7930d.png",
    backdrop: "02f9c393835194da60c9eba96c840882.png",
  },
  "orbit-kids": {
    poster: "cd788ab39c498f44c88bbcd9ba96c5e1.png",
    backdrop: "3cd977a1d12b5a0c853b97de4978d359.png",
  },
  "neon-harbor": {
    poster: "a65b5035a40d805b1c1b54eadad5447f.png",
    backdrop: "b1fe582ae90352a7ac9481b43398b832.png",
  },
  "the-quiet-archive": {
    poster: "3e17a9b0e2ff65fe2600372be455224f.png",
    backdrop: "1bf846d576d12c5e547eeb6308deb1ca.png",
  },
  "little-comet": {
    poster: "a0f0835a491dfb065821955830c3e7ca.png",
    backdrop: "10533de108f4adc01925a443c0f3542f.png",
  },
  "dust-and-diesel": {
    poster: "0e67d489ec4f21582791c385d7aa3003.png",
    backdrop: "ac5f9d293eb8d0a5e207b25d59d0cebd.png",
  },
  "glass-orchard": {
    poster: "482b99ab473deffa3bfe80a5501a0857.png",
    backdrop: "9c6a87535f661f04441863df1ceb013e.png",
  },
  "kappa-lane": {
    poster: "ca0a43a5c3bac0fed16b6e19acd12962.png",
    backdrop: "9a3479b647f0dbaf4ee4ddc3d5f1a178.png",
  },
};

async function main() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error("MONGODB_URI was not loaded.");
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log(`Connected to database: ${mongoose.connection.name}`);

  let titlesAdded = 0;
  let seasonsAdded = 0;
  let episodesAdded = 0;
  let titlesSkipped = 0;

  for (const { id, seasons, ...fields } of SEED_TITLES) {
    let title = await Title.findOne({ slug: id });

    if (!title) {
      const images = artwork[id];

      title = await Title.create({
        ...fields,
        slug: id,
        published: true,
        posterUrl: `/artwork/images/${images.poster}`,
        backdropUrl: `/artwork/images/${images.backdrop}`,
      });

      titlesAdded++;
      console.log(`Added title: ${title.title}`);
    } else {
      titlesSkipped++;
      console.log(`Preserved existing title: ${title.title}`);
    }

    for (const seasonData of seasons ?? []) {
      let season = await Season.findOne({
        title: title._id,
        number: seasonData.number,
      });

      if (!season) {
        season = await Season.create({
          title: title._id,
          number: seasonData.number,
        });
        seasonsAdded++;
      }

      for (const episodeData of seasonData.episodes) {
        const existingEpisode = await Episode.findOne({
          season: season._id,
          number: episodeData.number,
        });

        if (!existingEpisode) {
          await Episode.create({
            title: title._id,
            season: season._id,
            seasonNumber: seasonData.number,
            number: episodeData.number,
            name: episodeData.title,
            runtime: episodeData.runtime,
            summary: episodeData.summary,
          });
          episodesAdded++;
        }
      }
    }
  }

  console.log("\nImport finished.");
  console.log({ titlesAdded, titlesSkipped, seasonsAdded, episodesAdded });
}

main()
  .catch((error) => {
    console.error("Import failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
