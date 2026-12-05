import "server-only";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export type UserProfile = {
  id: string;
  full_name: string;
  role: "admin" | "manager" | "line_writer" | "viewer";
  assigned_line: number | null;
  is_active: boolean;
};

export async function requireProfile(): Promise<UserProfile> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Defense-in-depth: also enforce MFA AAL2 inside the DAL
  if (process.env.ENFORCE_MFA !== "false") {
    const { data: aalData } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalData?.currentLevel !== "aal2") {
      redirect("/mfa");
    }
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, assigned_line, is_active")
    .eq("id", user.id)
    .single();

  if (error || !profile || !profile.is_active) {
    redirect("/login?error=inactive");
  }

  return profile as UserProfile;
}

export async function getFifoPurchaseOrders() {
  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("purchase_orders")
    .select(
      "id, po_number, season, brand, total_order_qty, forwarder_cutoff, buyer_crd, po_status"
    )
    .is("deleted_at", null)
    .order("buyer_crd", { ascending: true })
    .order("forwarder_cutoff", { ascending: true })
    .limit(100);

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getRecentProductionLogs() {
  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("daily_production_logs")
    .select(
      "id, style_code, log_date, line_number, target_qty, produced_qty, purchase_orders(po_number)"
    )
    .order("log_date", { ascending: false })
    .order("line_number", { ascending: true })
    .limit(50);

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getRecentUploadBatches() {
  const profile = await requireProfile();
  if (!["admin", "manager"].includes(profile.role)) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("upload_batches")
    .select("id, file_name, rows_processed, status, created_at")
    .order("created_at", { ascending: false })
    .limit(15);

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function writeAuditLog(params: {
  userId: string;
  action: "CREATE" | "UPDATE" | "SOFT_DELETE" | "UPLOAD" | "ROLLBACK" | "EXPORT";
  tableName: string;
  recordId: string;
  oldData?: unknown;
  newData?: unknown;
}) {
  const supabase = await createClient();
  await supabase.from("audit_logs").insert({
    user_id: params.userId,
    action: params.action,
    table_name: params.tableName,
    record_id: params.recordId,
    old_data: params.oldData ?? null,
    new_data: params.newData ?? null,
  });
}
