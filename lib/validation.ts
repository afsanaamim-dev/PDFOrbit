import { z } from "zod";

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72),
});

export const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  avatarUrl: z.string().url().max(2048).nullable().optional(),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(5000),
});

export const feedbackSchema = z.object({
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(5000),
  category: z.enum(["bug", "feature", "general"]).default("general"),
});

export const historySchema = z.object({
  toolSlug: z.string().trim().min(1).max(100),
  toolName: z.string().trim().min(1).max(120),
  fileName: z.string().trim().min(1).max(255).optional(),
  status: z.enum(["pending", "completed", "failed"]),
  action: z.enum(["reserve", "complete", "refund"]),
  operationId: z.string().uuid(),
});
