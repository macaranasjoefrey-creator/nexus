import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "NexusDesk Remote Control",
    short_name: "NexusDesk",
    description:
      "Low-latency peer-to-peer remote desktop control, fleet management, and audit console.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#090d16",
    theme_color: "#2563eb",
    icons: [
      {
        src: "/pwa-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
