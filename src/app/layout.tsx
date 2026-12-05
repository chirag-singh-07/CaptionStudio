import type { Metadata } from "next";
import {
  Inter,
  JetBrains_Mono,
  Montserrat,
  Noto_Sans_Gujarati,
  Playfair_Display,
  Plus_Jakarta_Sans,
  Space_Grotesk,
} from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const notoGujarati = Noto_Sans_Gujarati({
  subsets: ["gujarati", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-gujarati",
});
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
});
const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-plus-jakarta",
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "700", "800"],
  variable: "--font-jetbrains-mono",
});
const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-montserrat",
});
const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-playfair",
});

export const metadata: Metadata = {
  title: "Caption Studio — AI Video Caption Workstation",
  description:
    "Lightweight creator workstation for English, Hinglish, and Gujarati AI captions, animated overlays, interactive timeline editing, and MP4 export.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${inter.variable} ${notoGujarati.variable} ${spaceGrotesk.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} ${montserrat.variable} ${playfair.variable}`}
    >
      <body className="min-h-screen bg-[#101113] text-[#F4F4F5] antialiased selection:bg-[#D3F36B] selection:text-[#141610]">
        {children}
      </body>
    </html>
  );
}
