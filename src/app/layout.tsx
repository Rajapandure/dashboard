import type { Metadata } from "next";
import "./globals.css";

// Required so Next.js 16 injects per-request CSP nonces on every page
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "PPC Internal CRM & Production Dashboard",
  description: "Security-hardened internal PPC & production tracking dashboard",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
