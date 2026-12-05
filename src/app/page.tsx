import Link from "next/link";
import {
  requireProfile,
  getFifoPurchaseOrders,
  getRecentProductionLogs,
} from "@/lib/dal/ppc";
import { Upload, ShieldCheck, LogOut, Package, Factory } from "lucide-react";

export default async function DashboardPage() {
  const profile = await requireProfile();
  const [orders, logs] = await Promise.all([
    getFifoPurchaseOrders(),
    getRecentProductionLogs(),
  ]);

  const totalOrderQty = orders.reduce((sum, o) => sum + o.total_order_qty, 0);
  const totalProduced = logs.reduce((sum, l) => sum + l.produced_qty, 0);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-6 w-6 text-emerald-600" />
            <div>
              <h1 className="text-base font-semibold text-slate-900">
                PPC Control Tower
              </h1>
              <p className="text-xs text-slate-500">
                {profile.full_name} • Role:{" "}
                <span className="font-medium uppercase">{profile.role}</span>
                {profile.assigned_line ? ` (Line ${profile.assigned_line})` : ""} • MFA Verified
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {["admin", "manager"].includes(profile.role) && (
              <Link
                href="/upload"
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                <Upload className="h-4 w-4" />
                Daily Upload
              </Link>
            )}
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Active POs (FIFO)</span>
              <Package className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">{orders.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Total Order Qty</span>
              <Package className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {totalOrderQty.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Recent Logged Output</span>
              <Factory className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-700">
              {totalProduced.toLocaleString()}
            </p>
          </div>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              FIFO Purchase Orders (Sorted by Buyer CRD & Forwarder Cut-off)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">PO No</th>
                  <th className="px-4 py-3">Season</th>
                  <th className="px-4 py-3">Brand</th>
                  <th className="px-4 py-3 text-right">Order Qty</th>
                  <th className="px-4 py-3">Forwarder Cut-off</th>
                  <th className="px-4 py-3">Buyer CRD</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No purchase orders yet. Insert sample POs in Supabase or upload your daily sheet.
                    </td>
                  </tr>
                ) : (
                  orders.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{po.po_number}</td>
                      <td className="px-4 py-3 text-slate-600">{po.season}</td>
                      <td className="px-4 py-3 text-slate-600">{po.brand}</td>
                      <td className="px-4 py-3 text-right font-medium">
                        {po.total_order_qty.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{po.forwarder_cutoff}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{po.buyer_crd}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-700">
                          {po.po_status.replace("_", " ")}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Daily Production Logs
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Line</th>
                  <th className="px-4 py-3">Style Code</th>
                  <th className="px-4 py-3 text-right">Target</th>
                  <th className="px-4 py-3 text-right">Produced</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No daily production logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-900">{log.log_date}</td>
                      <td className="px-4 py-3 font-medium text-slate-700">
                        Line {log.line_number}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{log.style_code}</td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        {log.target_qty.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {log.produced_qty.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
