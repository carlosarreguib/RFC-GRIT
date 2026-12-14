import { z } from "zod";
import { ROLES } from "@/lib/permissions";

export const emailSchema = z.email();
export const passwordSchema = z.string().min(8);

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1) });

export const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "passwordMismatch" });

export const createUserSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().max(120).optional(),
  password: passwordSchema,
  role: z.enum(ROLES),
  repId: z.uuid().optional(),
});

export const updateUserSchema = z.object({
  id: z.uuid(),
  fullName: z.string().trim().max(120).optional(),
  role: z.enum(ROLES).optional(),
  repId: z.uuid().nullable().optional(),
  active: z.boolean().optional(),
});

export const resetPasswordSchema = z.object({ id: z.uuid(), password: passwordSchema });
