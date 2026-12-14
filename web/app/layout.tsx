import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const sans = Schibsted_Grotesk({ subsets: ["latin"], weight: ["400", "500", "700", "800", "900"], variable: "--font-schibsted", display: "swap" });

export const metadata: Metadata = {
  title: "Harvo · Book the loss. Keep the coin.",
  description: "An AI agent on Solana that books your crypto losses for tax while you sleep, and you keep every coin.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1636e8" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
