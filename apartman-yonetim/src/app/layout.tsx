import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Apartman Yönetim Paneli",
  description: "9 daire + 1 dükkan apartman yönetim sistemi",
  // Telefonda "Ana ekrana ekle" ile uygulama gibi tam ekran açılır
  appleWebApp: { capable: true, title: "Apartman", statusBarStyle: "default" },
};

export const viewport = {
  themeColor: "#1e3a8a",
  width: "device-width",
  initialScale: 1,
};

export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  return (
    <html lang="tr">
      <body>
        {user && <Nav userName={user.name} />}
        <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
