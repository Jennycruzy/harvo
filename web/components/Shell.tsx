import Link from "next/link";
import { Attribution } from "./Attribution";
import { BlinkLinks } from "./BlinkLinks";
import { Logo } from "./Logo";

/** `short` is the label on a phone, so all six links stay on one row; the link keeps its full name for screen readers. */
const nav = [
  { href: "/app", label: "Portfolio", short: "Portfolio" },
  { href: "/app/runs", label: "Every run", short: "Runs" },
  { href: "/app/dry-run", label: "Try a wallet", short: "Try it" },
  { href: "/app/replay", label: "Replay", short: "Replay" },
  { href: "/app/verify", label: "Verify", short: "Verify" },
];

export function Header({ onField = false }: { onField?: boolean }) {
  const ink = onField ? "text-white" : "text-ink";
  return (
    <header>
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4 sm:px-10">
        <Link href="/" className={`flex items-center gap-2.5 text-[22px] font-black tracking-tight no-underline ${ink}`}>
          <Logo />
          Harvo
        </Link>
        <nav aria-label="Main" className="flex items-center gap-x-3 text-[13.5px] font-medium whitespace-nowrap max-sm:w-full max-sm:justify-between sm:gap-x-5 sm:text-[15px]">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-label={n.label} className={`py-2 no-underline opacity-80 transition-opacity hover:opacity-100 ${ink}`}>
              <span className="sm:hidden" aria-hidden="true">{n.short}</span>
              <span className="max-sm:hidden" aria-hidden="true">{n.label}</span>
            </Link>
          ))}
          <Link href="/app/setup" className={onField ? "btn btn-light min-h-[40px] px-3 text-[13.5px] sm:px-4 sm:text-[15px]" : "btn min-h-[40px] px-3 text-[13.5px] sm:px-4 sm:text-[15px]"}>
            Set up
          </Link>
        </nav>
      </div>
    </header>
  );
}

/** The landing page is its own page: in-page links and one way into the app. */
export function LandingHeader() {
  // The same words as the app menu for the same pages, then the two sections of this page.
  const links = [
    ...nav.filter((n) => n.href !== "/app").map((n) => ({ href: n.href, label: n.label })),
    { href: "#how", label: "How it works" },
    { href: "#limits", label: "Limits and safety" },
  ];
  return (
    <header>
      <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-x-6 px-5 py-4 sm:px-10">
        <Link href="/" className="flex items-center gap-2.5 text-[22px] font-black tracking-tight text-ink no-underline">
          <Logo /> Harvo
        </Link>
        <nav aria-label="On this page" className="flex items-center gap-x-6 text-[15px] font-medium">
          {links.map((n) => (
            <a key={n.href} href={n.href} className="hidden py-2 text-ink no-underline opacity-80 transition-opacity hover:opacity-100 lg:inline">
              {n.label}
            </a>
          ))}
          <Link href="/app" className="btn min-h-[42px] px-5 text-[15px]">Open the app</Link>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="field mt-20 rounded-none">
      <div className="mx-auto grid max-w-[1240px] gap-8 px-5 py-12 sm:grid-cols-[1.2fr_1fr] sm:px-10">
        <div>
          <p className="flex items-center gap-2.5 text-2xl font-black tracking-tight"><Logo /> Harvo</p>
          <p className="mt-3 max-w-md text-[17px] text-white/85">Book the loss. Keep the coin. An AI agent on Solana that checks your coins every 30 minutes.</p>
        </div>
        <div className="space-y-2 text-sm text-white/85 [&_a]:text-white [&_.text-muted]:text-white/85">
          <p>Not tax advice. Rules differ by country and may change.</p>
          <Attribution />
          <BlinkLinks compact />
          <p><Link href="/#limits">Limits and safety</Link></p>
          <p><Link href="/burns">$HARVO burns</Link></p>
          <p><Link href="/about">About Harvo</Link></p>
          <p><a href="https://x.com/use_harvo" target="_blank" rel="noreferrer">Harvo on X</a></p>
        </div>
      </div>
    </footer>
  );
}

/** App pages: a cobalt band with the title, then the work on the ice ground. */
export function Page({ title, lead, children }: { title: string; lead?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <div className="field rounded-none rounded-b-[36px] pb-10">
        <Header onField />
        <div className="mx-auto max-w-[1240px] px-5 pt-6 sm:px-10 sm:pt-10">
          <h1 className="text-4xl font-black leading-[1.02] tracking-[-0.035em] sm:text-6xl">{title}</h1>
          {lead ? <p className="mt-3 max-w-2xl text-lg text-white/85">{lead}</p> : null}
        </div>
      </div>
      <main id="main" className="mx-auto w-full max-w-[1240px] flex-1 px-5 pt-10 sm:px-10">{children}</main>
      <Footer />
    </div>
  );
}
