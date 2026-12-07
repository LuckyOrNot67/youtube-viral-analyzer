import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { ThemeToggle } from "@/components/ThemeToggle";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", variable: "--font-serif" });

export const metadata: Metadata = {
  title: "ClipFirst · Les vidéos qui cartonnent, à sortir en Short",
  description: "Les vidéos YouTube qui explosent chez tes créateurs préférés et dans ta niche, à sortir en Short en un clic.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" data-theme="fun" className={`${sans.variable} ${mono.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        {/* Thème choisi (clair ou sombre), sinon celui du téléphone, appliqué avant l'affichage. */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("yva-theme");if(!t)t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"fun";document.documentElement.dataset.theme=t}catch(e){}` }} />
      </head>
      <body>
        <header className="topbar">
          <div className="topbar-in">
            <Link href="/" className="logo" aria-label="ClipFirst, nouvelle recherche">
              <span className="logo-mark" aria-hidden>
                {/* Un clip vertical (9:16) avec le bouton lecture citron : la vidéo qu'on sort en premier. */}
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none">
                  <rect x="6" y="2.5" width="12" height="19" rx="3.2" fill="#fff" />
                  <path d="M10.4 8.6v6.8l5.4-3.4z" fill="var(--lime)" stroke="#111013" strokeWidth="1.3" strokeLinejoin="round" />
                </svg>
              </span>
              <span>Clip<span className="logo-first">First</span></span>
            </Link>
            <ThemeToggle />
          </div>
        </header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
