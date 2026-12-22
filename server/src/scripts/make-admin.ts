import mongoose from "mongoose";
import { env } from "../config/env";
import { User } from "../models/User";

const email = process.argv[2]?.toLowerCase();
if (!email) {
  console.error("Usage: npm run make-admin -- someone@example.com");
  process.exit(1);
}
async function main() {
  await mongoose.connect(env.MONGODB_URI);
  const user = await User.findOneAndUpdate({ email }, { role: "admin" });
  console.log(user ? `${email} is now an admin. They must sign in again.` : `No user with email ${email}. Register first.`);
  await mongoose.disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
