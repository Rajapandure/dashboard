"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/ratelimit";
import { z } from "zod";

const LoginSchema = z.object({
  email: z.string().trim().email("Enter a valid work email."),
  password: z.string().min(6, "Password must be at least 6 characters."),
});

export async function signInAction(input: { email: string; password: string }) {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  const rl = await checkRateLimit(`login:${ip}`, 10, 60);
  if (!rl.success) {
    return {
      ok: false,
      error: "Too many login attempts. Please wait 1 minute and try again.",
    };
  }

  const parsed = LoginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid login details.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return { ok: false, error: "Invalid credentials or account not authorized." };
  }

  return { ok: true };
}
