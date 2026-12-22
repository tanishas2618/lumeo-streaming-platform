import { z } from "zod";

const name = z.string().trim().min(1, "Enter a name").max(30);
const avatarHue = z.number().int().min(0).max(359);
const pin = z.string().regex(/^\d{4,6}$/, "PIN must contain 4 to 6 digits");

export const createProfileBody = z.object({
  name,
  isKids: z.boolean().default(false),
  avatarHue: avatarHue.optional(),
});

export const updateProfileBody = z
  .object({
    name: name.optional(),
    isKids: z.boolean().optional(),
    avatarHue: avatarHue.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "Provide at least one field to update",
  });

export const setParentPinBody = z.object({
  currentPassword: z.string().min(1),
  pin,
});

export const selectProfileBody = z.object({
  pin: pin.optional(),
});
