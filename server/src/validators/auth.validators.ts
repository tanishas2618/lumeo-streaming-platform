import { z } from "zod";

export const registerBody = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.email("Enter a valid email address").max(254),
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    .max(128)
    .regex(/[A-Za-z]/, "Include at least one letter")
    .regex(/[0-9]/, "Include at least one number"),
});

export const loginBody = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password").max(128),
});

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1, "Enter your current password").max(128),
  newPassword: registerBody.shape.password,
});
