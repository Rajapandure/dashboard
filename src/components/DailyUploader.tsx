"use client";

import { useState } from "react";
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { uploadDailyProductionBatch } from "@/app/upload/actions";
import {
  DailyProductionRowSchema,
  type DailyProductionRow,
} from "@/lib/validators/production";
import { UploadCloud, CheckCircle2, AlertCircle } from "lucide-react";

function normalizeCellValue(val: unknown): unknown {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if ("result" in obj) return normalizeCellValue(obj.result);
    if ("text" in obj) return String(obj.text);
  }
  return val;
}

async function parseSpreadsheetFile(file: File): Promise<Record<string, unknown>[]> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".csv")) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    if (parsed.errors.length > 0) {
      throw new Error(`CSV parse error: ${parsed.errors[0].message}`);
    }
    return parsed.data;
  }

  if (lowerName.endsWith(".xlsx")) {
    const buffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new Error("No worksheet found in Excel file.");

    const headers: string[] = [];
    const rows: Record<string, unknown>[] = [];

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        row.eachCell((cell, colNumber) => {
          headers[colNumber] = String(normalizeCellValue(cell.value)).trim();
        });
        return;
      }

      const record: Record<string, unknown> = {};
      let hasData = false;
      row.eachCell((cell, colNumber) => {
        const key = headers[colNumber];
        if (key) {
          const v = normalizeCellValue(cell.value);
          if (v !== "") hasData = true;
          record[key] = v;
        }
      });

      if (hasData) rows.push(record);
    });

    return rows;
  }

  throw new Error("Unsupported file format. Please upload a .xlsx or .csv file.");
}

export function DailyUploader() {
  const [status, setStatus] = useState<{
    type: "idle" | "loading" | "success" | "error";
    message: string;
  }>({ type: "idle", message: "" });

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setStatus({ type: "loading", message: "Parsing and validating file..." });

    try {
      const rawRows = await parseSpreadsheetFile(file);

      if (rawRows.length === 0) {
        setStatus({ type: "error", message: "The uploaded file has no data rows." });
        return;
      }

      const validatedRows: DailyProductionRow[] = [];
      for (let i = 0; i < rawRows.length; i++) {
        const res = DailyProductionRowSchema.safeParse(rawRows[i]);
        if (!res.success) {
          setStatus({
            type: "error",
            message: `Row ${i + 2} error: ${res.error.issues[0]?.message}`,
          });
          return;
        }
        validatedRows.push(res.data);
      }

      let totalUploaded = 0;
      for (let i = 0; i < validatedRows.length; i += 500) {
        const chunk = validatedRows.slice(i, i + 500);
        const result = await uploadDailyProductionBatch({
          fileName: file.name,
          rows: chunk,
        });

        if (!result.ok) {
          setStatus({ type: "error", message: result.error ?? "Upload failed." });
          return;
        }
        totalUploaded += result.rowsProcessed ?? chunk.length;
      }

      setStatus({
        type: "success",
        message: `Successfully synced ${totalUploaded} rows from ${file.name}.`,
      });
    } catch (err) {
      setStatus({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to process file.",
      });
    } finally {
      e.target.value = "";
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-slate-900">
          Upload Daily Production Excel (.xlsx) / CSV (.csv)
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Required columns: <code>po_number</code>, <code>style_code</code>,{" "}
          <code>log_date</code> (YYYY-MM-DD), <code>line_number</code>,{" "}
          <code>target_qty</code>, <code>produced_qty</code>. Re-uploading safely updates existing rows.
        </p>
      </div>

      <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-8 hover:bg-slate-100">
        <UploadCloud className="mb-2 h-8 w-8 text-slate-400" />
        <span className="text-sm font-medium text-slate-700">
          Click to select .xlsx or .csv file
        </span>
        <input
          type="file"
          accept=".xlsx,.csv"
          onChange={handleFileChange}
          className="hidden"
        />
      </label>

      {status.type !== "idle" && (
        <div
          className={`mt-4 flex items-center gap-2 rounded-lg p-3 text-sm ${
            status.type === "success"
              ? "bg-emerald-50 text-emerald-800"
              : status.type === "error"
              ? "bg-red-50 text-red-800"
              : "bg-slate-100 text-slate-700"
          }`}
        >
          {status.type === "success" && <CheckCircle2 className="h-4 w-4" />}
          {status.type === "error" && <AlertCircle className="h-4 w-4" />}
          <span>{status.message}</span>
        </div>
      )}
    </div>
  );
}
