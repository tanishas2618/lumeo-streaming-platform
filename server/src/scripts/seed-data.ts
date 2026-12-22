/** Sample catalogue used by `npm run seed`. Invented titles for development only. */
export type SeedEpisode = { number: number; title: string; runtime: number; summary: string };
export type SeedSeason = { number: number; episodes: SeedEpisode[] };
export type SeedTitle = {
  id: string;
  type: "movie" | "series";
  title: string;
  year: number;
  maturity: "U" | "U/A 7+" | "U/A 13+" | "U/A 16+" | "A";
  runtime?: number;
  genres: string[];
  synopsis: string;
  cast: string[];
  featured?: boolean;
  seasons?: SeedSeason[];
};

export const SEED_TITLES: SeedTitle[] = [
  { id: "the-last-lighthouse", type: "movie", title: "The Last Lighthouse", year: 2024, maturity: "U/A 13+", runtime: 118, genres: ["Thriller", "Drama"], featured: true,
    synopsis: "A retired keeper returns to a decommissioned lighthouse to settle his late brother's estate and finds the lamp still burning every night, though no one has lived there for years.",
    cast: ["Ilan Verhoeven", "Mira Castellan", "Tobias Reuel"] },
  { id: "monsoon-circuit", type: "movie", title: "Monsoon Circuit", year: 2023, maturity: "U/A 16+", runtime: 126, genres: ["Action", "Thriller"],
    synopsis: "During the heaviest rains in a decade, a courier racing across a flooded city must deliver a sealed case before the river gates open.",
    cast: ["Devraj Khanolkar", "Sana Merrick", "Oskar Lindqvist"] },
  { id: "paper-moons", type: "movie", title: "Paper Moons", year: 2022, maturity: "U/A 13+", runtime: 109, genres: ["Romance", "Drama"],
    synopsis: "Two set designers working night shifts at a fading film studio build a quiet friendship out of the miniatures they were hired to destroy.",
    cast: ["Leona Fairweather", "Rohan Adeyemi"] },
  { id: "hollow-ridge", type: "series", title: "Hollow Ridge", year: 2024, maturity: "U/A 16+", genres: ["Mystery", "Thriller"],
    synopsis: "When a hiker vanishes from a mountain town that has no police station, a school bus driver starts asking questions nobody wants answered.",
    cast: ["Marguerite Oyelaran", "Pavel Dunmore", "Ines Calloway"],
    seasons: [
      { number: 1, episodes: [
        { number: 1, title: "The Last Bus", runtime: 52, summary: "A routine evening route ends with an empty seat and a missing backpack." },
        { number: 2, title: "Trail Markers", runtime: 49, summary: "The search party finds a trail that is not on any map." },
        { number: 3, title: "Quiet Hours", runtime: 51, summary: "The town council agrees to cooperate, but only after dark." } ] },
      { number: 2, episodes: [
        { number: 1, title: "Thaw", runtime: 54, summary: "Spring uncovers what the winter hid." },
        { number: 2, title: "Second Signal", runtime: 50, summary: "A radio message arrives from a frequency that was shut down years ago." } ] } ] },
  { id: "saffron-street", type: "series", title: "Saffron Street", year: 2023, maturity: "U/A 13+", genres: ["Comedy", "Drama"],
    synopsis: "Three generations of one family run a failing spice shop on a street that is being redeveloped around them.",
    cast: ["Anwar Pellegrino", "Kavya Thornbury", "Joaquim Strand"],
    seasons: [ { number: 1, episodes: [
      { number: 1, title: "Opening Hours", runtime: 28, summary: "The shop reopens after a flood with one working scale and no customers." },
      { number: 2, title: "Bulk Order", runtime: 27, summary: "A restaurant chain asks for a year of supply, on a handshake." },
      { number: 3, title: "Inspection Day", runtime: 29, summary: "Every relative suddenly has an opinion about the licence." } ] } ] },
  { id: "orbit-kids", type: "movie", title: "Orbit Kids", year: 2023, maturity: "U", runtime: 92, genres: ["Animation", "Family"],
    synopsis: "A class of eight-year-olds accidentally boards a school-trip shuttle and has to get home using nothing but a lunchbox map.",
    cast: ["Tessa Brandvold", "Imran Kessler"] },
  { id: "neon-harbor", type: "movie", title: "Neon Harbor", year: 2021, maturity: "U/A 16+", runtime: 131, genres: ["Sci-Fi", "Action"],
    synopsis: "In a port city where memories are traded as cargo, an inspector discovers a shipment that contains her own.",
    cast: ["Yara Solheim", "Kenji Arbuthnot", "Delphine Okoro"] },
  { id: "the-quiet-archive", type: "movie", title: "The Quiet Archive", year: 2024, maturity: "U/A 13+", runtime: 104, genres: ["Mystery", "Drama"],
    synopsis: "A junior archivist finds a box of letters that were never meant to be catalogued and a name that was removed from every register.",
    cast: ["Hana Wexcombe", "Dmitri Alcott"] },
  { id: "little-comet", type: "series", title: "Little Comet", year: 2022, maturity: "U", genres: ["Animation", "Family"],
    synopsis: "A curious comet visits a different backyard each week and learns what makes every home different.",
    cast: ["Pippa Lorimer", "Neel Ashworth"],
    seasons: [ { number: 1, episodes: [
      { number: 1, title: "Backyard One", runtime: 12, summary: "The comet lands beside a vegetable patch." },
      { number: 2, title: "The Rooftop", runtime: 12, summary: "A city rooftop garden teaches the comet about patience." },
      { number: 3, title: "Rain Day", runtime: 12, summary: "A puddle becomes the biggest ocean on the street." } ] } ] },
  { id: "dust-and-diesel", type: "movie", title: "Dust & Diesel", year: 2020, maturity: "U/A 13+", runtime: 122, genres: ["Action", "Adventure"],
    synopsis: "Two rival truckers are forced to share a cab on a three-day desert run with a cargo neither is allowed to open.",
    cast: ["Rafferty Voss", "Amara Quillfeather"] },
  { id: "glass-orchard", type: "movie", title: "Glass Orchard", year: 2023, maturity: "U/A 13+", runtime: 113, genres: ["Drama"],
    synopsis: "A widow keeps her late husband's greenhouse running through one last harvest while her children argue about selling the land.",
    cast: ["Beatrix Hallowell", "Samir Odenkirk", "Lucia Fenwick"] },
  { id: "kappa-lane", type: "movie", title: "Kappa Lane", year: 2022, maturity: "U/A 7+", runtime: 98, genres: ["Comedy", "Family"],
    synopsis: "A street cricket tournament between two neighbouring lanes gets out of hand when both teams hire the same coach.",
    cast: ["Rustam Beckwith", "Nilofar Greaves"] },
];