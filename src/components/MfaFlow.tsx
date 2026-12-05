"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ShieldAlert, KeyRound } from "lucide-react";

export function MfaFlow() {
  const router = useRouter();
  const [mode, setMode] = useState<"loading" | "enroll" | "verify">("loading");
  const [factorId, setFactorId] = useState<string>("");
  const [qrCode, setQrCode] = useState<string>("");
  const [secret, setSecret] = useState<string>("");
  const [code, setCode] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function initMfa() {
      const supabase = createClient();
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel === "aal2") {
        router.push("/");
        router.refresh();
        return;
      }

      const { data: factors, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) {
        setError(listErr.message);
        return;
      }

      const verifiedTotp = factors?.totp?.find((f) => f.status === "verified");
      if (verifiedTotp) {
        setFactorId(verifiedTotp.id);
        setMode("verify");
        return;
      }

      // Clean up any abandoned unverified TOTP factors before enrolling a fresh one
      const unverified = factors?.all?.filter(
        (f) => f.factor_type === "totp" && f.status === "unverified"
      );
      if (unverified?.length) {
        for (const f of unverified) {
          await supabase.auth.mfa.unenroll({ factorId: f.id });
        }
      }

      const { data: enrollData, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "PPC CRM Authenticator",
      });

      if (enrollErr || !enrollData) {
        setError(enrollErr?.message ?? "Failed to initialize 2FA setup.");
        return;
      }

      setFactorId(enrollData.id);
      setQrCode(enrollData.totp.qr_code);
      setSecret(enrollData.totp.secret);
      setMode("enroll");
    }

    initMfa();
  }, [router]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const supabase = createClient();
    const { data: challenge, error: challengeErr } = await supabase.auth.mfa.challenge({
      factorId,
    });

    if (challengeErr || !challenge) {
      setError(challengeErr?.message ?? "Could not start MFA challenge.");
      setSubmitting(false);
      return;
    }

    const { error: verifyErr } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.id,
      code: code.trim(),
    });

    if (verifyErr) {
      setError("Invalid 6-digit code. Please check your authenticator app and try again.");
      setSubmitting(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-700 text-white">
          <KeyRound className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            Two-Factor Authentication (2FA)
          </h1>
          <p className="text-xs text-slate-500">
            {mode === "enroll"
              ? "Scan this QR code with Google Authenticator or Authy"
              : "Enter the 6-digit code from your authenticator app"}
          </p>
        </div>
      </div>

      {mode === "loading" && (
        <p className="py-6 text-center text-sm text-slate-500">Checking security status...</p>
      )}

      {mode === "enroll" && qrCode && (
        <div className="mb-5 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-center">
          {/* Supabase returns an SVG data URI for the TOTP QR code */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrCode}
            alt="2FA QR Code"
            className="mx-auto h-44 w-44 rounded bg-white p-2"
          />
          <div className="text-xs text-slate-600">
            <span className="block font-medium text-slate-700">Manual Setup Key:</span>
            <code className="mt-1 inline-block break-all rounded bg-white px-2 py-1 font-mono text-[11px] text-slate-800">
              {secret}
            </code>
          </div>
        </div>
      )}

      {mode !== "loading" && (
        <form onSubmit={handleVerify} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              6-Digit Verification Code
            </label>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center font-mono text-lg tracking-widest focus:border-slate-900 focus:outline-none"
              placeholder="000000"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || code.length !== 6}
            className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? "Verifying..." : "Verify & Open Dashboard"}
          </button>
        </form>
      )}

      <form action="/auth/signout" method="post" className="mt-4 text-center">
        <button
          type="submit"
          className="text-xs font-medium text-slate-500 underline hover:text-slate-800"
        >
          Sign out and switch account
        </button>
      </form>
    </div>
  );
}
