import { z } from "zod";

export const DailyProductionRowSchema = z.object({
  po_number: z.string().trim().min(1, "PO Number is required"),
  style_code: z.string().trim().min(1, "Style Code is required"),
  log_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  line_number: z.coerce.number().int().min(1).max(100),
  target_qty: z.coerce.number().int().min(0),
  produced_qty: z.coerce.number().int().min(0),
});

export type DailyProductionRow = z.infer<typeof DailyProductionRowSchema>;

export const BatchUploadSchema = z.object({
  fileName: z.string().min(1),
  rows: z.array(DailyProductionRowSchema).min(1).max(500),
});
