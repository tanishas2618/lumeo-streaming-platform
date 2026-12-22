import type { Schema } from "mongoose";

/** Output `id` instead of `_id`/`__v` in JSON responses. `extra` can add or remove more fields. */
export function cleanJSON(schema: Schema, extra?: (ret: Record<string, unknown>) => void): void {
  schema.set("toJSON", {
    transform: (_doc, ret) => {
      const r = ret as Record<string, unknown>;
      r.id = String(r._id);
      delete r._id;
      delete r.__v;
      extra?.(r);
      return r;
    },
  });
}
