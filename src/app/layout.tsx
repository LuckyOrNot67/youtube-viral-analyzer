import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { ThemeToggle } from "@/components/ThemeToggle";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", variable: "--font-serif" });

export const metadata: Metadata = {
  title: "Pépite · Les vidéos qui explosent, à sortir en Short",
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
            <Link href="/" className="logo" aria-label="Pépite, retour à la recherche">
              <span className="logo-mark" aria-hidden>
                {/* Une pépite taillée : le citron pour la face qui brille. */}
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" strokeLinejoin="round" strokeLinecap="round">
                  <path d="M6.5 3.5h11l4 5.5L12 20.5 2.5 9z" fill="#fff" />
                  <path d="M2.5 9h19M9.5 3.5 8 9l4 11.5L16 9l-1.5-5.5" stroke="var(--accent)" strokeWidth="1.4" />
                  <path d="M8 9h8l-4 11.5z" fill="var(--lime)" />
                </svg>
              </span>
              Pépite
            </Link>
            <ThemeToggle />
          </div>
        </header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
