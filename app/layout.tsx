import type { Metadata } from "next";
import Link from "next/link";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import "./globals.css";

export const metadata: Metadata = {
  title: "SpriteForge",
  description: "AI-ready sprite sheet production workspace"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-forge-line bg-[#10091f]/80 backdrop-blur">
          <nav className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
            <Link href="/dashboard" className="glow-text text-lg font-black tracking-wide text-forge-ink">
              SpriteForge
            </Link>
            <div className="flex flex-wrap items-center justify-end gap-2 text-sm text-forge-muted">
              <ThemeSwitcher />
              <Link className="btn" href="/dashboard">Dashboard</Link>
              <Link className="btn" href="/account">Account</Link>
            </div>
          </nav>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
