import Link from "next/link";
import type { ReactNode } from "react";
export default function PolicyLayout({ children }: { children: ReactNode }) {
  return (
    <div className="policy-shell">
      <header className="policy-header">
        <Link href="/" className="policy-brand">
          Oura Insights.
        </Link>
        <Link href="/">Back to dashboard ↗</Link>
      </header>
      <main className="policy-content">{children}</main>
      <nav className="policy-footer" aria-label="Policy navigation">
        <Link href="/privacy">Privacy policy</Link>
        <Link href="/terms">Terms of service</Link>
      </nav>
    </div>
  );
}
