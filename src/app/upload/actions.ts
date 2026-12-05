"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireProfile, writeAuditLog } from "@/lib/dal/ppc";
import { checkRateLimit } from "@/lib/ratelimit";
import { BatchUploadSchema } from "@/lib/validators/production";

export async function uploadDailyProductionBatch(input: unknown) {
  const profile = await requireProfile();
  if (!["admin", "manager"].includes(profile.role)) {
    return { ok: false, error: "Unauthorized: Admin or Manager role required." };
  }

  const rl = await checkRateLimit(`upload:${profile.id}`, 30, 60);
  if (!rl.success) {
    return { ok: false, error: "Upload rate limit reached. Please wait a minute." };
  }

  const parsed = BatchUploadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid batch payload.",
    };
  }

  const { fileName, rows } = parsed.data;
  const supabase = await createClient();

  const uniquePoNumbers = Array.from(new Set(rows.map((r) => r.po_number)));
  const { data: poRecords, error: poError } = await supabase
    .from("purchase_orders")
    .select("id, po_number")
    .in("po_number", uniquePoNumbers)
    .is("deleted_at", null);

  if (poError) return { ok: false, error: poError.message };

  const poMap = new Map((poRecords ?? []).map((p) => [p.po_number, p.id]));
  const missingPos = uniquePoNumbers.filter((num) => !poMap.has(num));
  if (missingPos.length > 0) {
    return {
      ok: false,
      error: `Unknown PO number(s): ${missingPos.slice(0, 5).join(", ")}`,
    };
  }

  const { data: batch, error: batchError } = await supabase
    .from("upload_batches")
    .insert({
      file_name: fileName,
      uploaded_by: profile.id,
      rows_processed: rows.length,
      status: "success",
    })
    .select("id")
    .single();

  if (batchError || !batch) {
    return { ok: false, error: batchError?.message ?? "Failed to create upload batch." };
  }

  const payload = rows.map((r) => ({
    po_id: poMap.get(r.po_number)!,
    style_code: r.style_code,
    log_date: r.log_date,
    line_number: r.line_number,
    target_qty: r.target_qty,
    produced_qty: r.produced_qty,
    uploaded_by: profile.id,
    batch_id: batch.id,
  }));

  const { error: upsertError } = await supabase
    .from("daily_production_logs")
    .upsert(payload, {
      onConflict: "po_id,style_code,log_date,line_number",
    });

  if (upsertError) {
    await supabase
      .from("upload_batches")
      .update({ status: "failed", error_summary: { message: upsertError.message } })
      .eq("id", batch.id);
    return { ok: false, error: upsertError.message };
  }

  await writeAuditLog({
    userId: profile.id,
    action: "UPLOAD",
    tableName: "daily_production_logs",
    recordId: batch.id,
    newData: { fileName, rowsProcessed: rows.length },
  });

  revalidatePath("/");
  revalidatePath("/upload");
  return { ok: true, batchId: batch.id, rowsProcessed: rows.length };
}

export async function rollbackUploadBatch(batchId: string) {
  const profile = await requireProfile();
  if (profile.role !== "admin") {
    return { ok: false, error: "Only Admins can roll back batches." };
  }

  const supabase = await createClient();
  const { error: delError } = await supabase
    .from("daily_production_logs")
    .delete()
    .eq("batch_id", batchId);

  if (delError) return { ok: false, error: delError.message };

  await supabase
    .from("upload_batches")
    .update({ status: "rolled_back" })
    .eq("id", batchId);

  await writeAuditLog({
    userId: profile.id,
    action: "ROLLBACK",
    tableName: "upload_batches",
    recordId: batchId,
  });

  revalidatePath("/");
  revalidatePath("/upload");
  return { ok: true };
}
