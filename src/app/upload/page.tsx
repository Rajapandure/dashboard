import Link from "next/link";
import { requireProfile, getRecentUploadBatches } from "@/lib/dal/ppc";
import { DailyUploader } from "@/components/DailyUploader";
import { rollbackUploadBatch } from "@/app/upload/actions";
import { ArrowLeft, RotateCcw } from "lucide-react";

export default async function UploadPage() {
  const profile = await requireProfile();
  const batches = await getRecentUploadBatches();

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
        <span className="text-xs text-slate-500">Role: {profile.role}</span>
      </div>

      <DailyUploader />

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 className="text-base font-semibold text-slate-900">Recent Upload Batches</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">File Name</th>
                <th className="px-4 py-3 text-right">Rows</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Uploaded At</th>
                {profile.role === "admin" && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No uploads yet.
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{b.file_name}</td>
                    <td className="px-4 py-3 text-right">{b.rows_processed}</td>
                    <td className="px-4 py-3 capitalize">{b.status.replace("_", " ")}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {new Date(b.created_at).toLocaleString()}
                    </td>
                    {profile.role === "admin" && (
                      <td className="px-4 py-3 text-right">
                        {b.status === "success" && (
                          <form
                            action={async () => {
                              "use server";
                              await rollbackUploadBatch(b.id);
                            }}
                          >
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Rollback
                            </button>
                          </form>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
