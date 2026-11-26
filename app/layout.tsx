import type { Metadata, Viewport } from "next";
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-dm-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "NexusDesk Remote Control",
  description:
    "Self-hosted low-latency WebRTC remote desktop controller, device fleet manager, and security audit console.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "NexusDesk",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "NexusDesk Remote Control",
    description:
      "Self-hosted low-latency WebRTC remote desktop controller, device fleet manager, and security audit console.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "NexusDesk Remote Control",
    description:
      "Self-hosted low-latency WebRTC remote desktop controller, device fleet manager, and security audit console.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#090d16" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark ${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased selection:bg-primary/25 selection:text-foreground" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
