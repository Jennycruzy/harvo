import Link from "next/link";
import { Attribution } from "./Attribution";
import { BlinkLinks } from "./BlinkLinks";

const nav = [
  { href: "/app", label: "Portfolio" },
  { href: "/app/runs", label: "Every run" },
  { href: "/app/dry-run", label: "Try a wallet" },
  { href: "/app/setup", label: "Set up" },
  { href: "/app/replay", label: "Replay" },
  { href: "/app/verify", label: "Verify" },
];

export function Header() {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="text-xl font-extrabold tracking-tight text-green-ink no-underline">
          Harvo
        </Link>
        <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="py-2 text-ink no-underline hover:underline">
              {n.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-panel">
      <div className="mx-auto max-w-5xl space-y-2 px-4 py-8 text-sm text-muted">
        <p>Not tax advice. Rules differ by country and may change.</p>
        <Attribution />
        <BlinkLinks compact />
        <p>
          <Link href="/#limits">Limits and safety</Link>
        </p>
      </div>
    </footer>
  );
}

export function Page({ title, lead, children }: { title: string; lead?: string; children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-4 pt-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-green-ink sm:text-4xl">{title}</h1>
        {lead ? <p className="mt-2 max-w-2xl text-lg text-muted">{lead}</p> : null}
        <div className="mt-6">{children}</div>
      </main>
      <Footer />
    </>
  );
}
