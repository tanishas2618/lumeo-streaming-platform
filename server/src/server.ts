import app from "./app";
import { env } from "./config/env";
import { connectDB } from "./config/db";

async function start() {
  try {
    await connectDB();
    app.listen(env.PORT, () => {
      console.log(`API running on http://localhost:${env.PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

start();
