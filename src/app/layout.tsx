import type { Metadata } from "next";
import "./globals.css";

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
    <html lang="en" className="dark">
      <head>
        {/* Non-blocking web fonts with local system fallbacks (including Nirmala UI / Shruti for Gujarati) */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&family=JetBrains+Mono:wght@500;700;800&family=Montserrat:ital,wght@0,600;0,700;0,800;0,900;1,700;1,900&family=Noto+Sans+Gujarati:wght@400;500;600;700;800&family=Playfair+Display:wght@600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Space+Grotesk:wght@600;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#101113] text-[#F4F4F5] antialiased selection:bg-[#D3F36B] selection:text-[#141610]">
        {children}
      </body>
    </html>
  );
}
