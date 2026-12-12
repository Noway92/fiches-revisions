import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import Nav from "./components/Nav";
import SyncHorsLigne from "./components/SyncHorsLigne";
import EnregistrerServiceWorker from "./service-worker";

const fontSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

// Applique le thème sauvegardé avant la première peinture pour éviter tout flash clair/sombre.
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("theme");var v=t==="light"?"light":"dark";document.documentElement.dataset.theme=v;document.documentElement.style.colorScheme=v;}catch(e){document.documentElement.dataset.theme="dark";document.documentElement.style.colorScheme="dark";}})();`;

export const metadata: Metadata = {
  title: "Fiches de révision",
  description: "Fiches de révision personnelles, recherche instantanée, schémas et assistant IA.",
  appleWebApp: {
    title: "Fiches",
    statusBarStyle: "black",
    capable: true,
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f7f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1017" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fr" className={`${fontSans.variable} ${fontMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-bg text-text antialiased">
        <EnregistrerServiceWorker />
        <SyncHorsLigne />
        <Nav />
        {children}
      </body>
    </html>
  );
}
