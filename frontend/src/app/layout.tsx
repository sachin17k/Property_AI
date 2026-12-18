import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Manrope, Playfair_Display } from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/components/providers";

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-manrope",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const cursive = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["italic"],
  variable: "--font-cursive",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Property AI | Visual Inspection Workspace",
  description: "AI-assisted visible property condition assessment and evidence review workspace.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${manrope.variable} ${mono.variable} ${cursive.variable}`}>
      <body className="min-h-screen antialiased font-sans">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
