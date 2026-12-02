import type { Metadata, Viewport } from "next";
import { MobileShell } from "@/components/mobile/shell";

export const metadata: Metadata = {
  title: "Kunci ERP Mobile",
  description: "Persetujuan dokumen, absensi GPS, pengajuan kasbon & biaya, pindai barcode dan KPI Kunci Group.",
  applicationName: "Kunci ERP",
  appleWebApp: { capable: true, title: "Kunci ERP", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: "#12493d", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  return <MobileShell>{children}</MobileShell>;
}
