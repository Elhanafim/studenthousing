import type { Metadata } from "next";
import { Lexend, Poppins, Reem_Kufi } from "next/font/google";
import "./globals.css";
import SessionProvider from "@/components/providers/SessionProvider";
import Navbar from "@/components/shared/Navbar";
import Footer from "@/components/shared/Footer";
import CookieBanner from "@/components/shared/CookieBanner";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  variable: "--font-poppins",
  display: "swap",
});

const lexend = Lexend({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  variable: "--font-lexend",
  display: "swap",
});

const reemKufi = Reem_Kufi({
  subsets: ["arabic"],
  variable: "--font-reem-kufi",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: {
    template: "%s | Bayt-Talib",
    default: "Bayt-Talib — Logement étudiant au Maroc, simple et sûr",
  },
  description:
    "Chambres, studios et appartements pour étudiants au Maroc. Annonces vérifiées à la main, hôtes identifiés, visite avant engagement et 0 % de commission.",
  keywords: ["logement étudiant", "maroc", "colocation", "studio", "casablanca", "rabat", "fès", "marrakech"],
  metadataBase: new URL("https://student-housing-morocco.vercel.app"),
  openGraph: {
    siteName: "Bayt-Talib",
    type: "website",
    locale: "fr_MA",
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={`${poppins.variable} ${lexend.variable} ${reemKufi.variable}`}>
      <body className="font-sans antialiased bg-background text-ink min-h-screen flex flex-col">
        <SessionProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
          <CookieBanner />
        </SessionProvider>
      </body>
    </html>
  );
}
