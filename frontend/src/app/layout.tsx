import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AeroMind — Traffic Intelligence Center",
  description:
    "Explore smart-city traffic patterns, intersection activity, adaptive signal simulations, optional YOLOv8 video analysis, and congestion forecasts.",
};

export const viewport: Viewport = {
  themeColor: "#F5F7F8",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} bg-aero-bg text-aero-text`}
    >
      <body className="min-h-screen overflow-x-hidden bg-aero-bg font-sans text-aero-text antialiased">
        {children}
      </body>
    </html>
  );
}
