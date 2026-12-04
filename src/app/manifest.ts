import type { MetadataRoute } from "next";

/** Installable mobile app (PWA) for field and approval work; the web workspace stays at /. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/m",
    name: "Kunci Group ERP",
    short_name: "Kunci ERP",
    description: "Aplikasi lapangan Kunci Group: persetujuan dokumen, absensi GPS, pengajuan kasbon & biaya, pindai barcode dan KPI.",
    start_url: "/m",
    scope: "/m",
    display: "standalone",
    orientation: "portrait",
    lang: "id",
    background_color: "#f6f8f7",
    theme_color: "#12493d",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Persetujuan", url: "/m/persetujuan" },
      { name: "Absensi", url: "/m/absen" },
      { name: "Pengajuan", url: "/m/pengajuan" },
      { name: "Pindai barcode", url: "/m/scan" },
    ],
  };
}
