"use client";
// Ana gezinme menüsü — mobilde açılır/kapanır, büyük dokunma alanları.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const LINKS = [
  { href: "/", label: "🏠 Ana Panel" },
  { href: "/daireler", label: "🚪 Daireler" },
  { href: "/aidat", label: "💰 Aidat" },
  { href: "/giderler", label: "🧾 Giderler" },
  { href: "/kararlar", label: "📋 Kararlar" },
  { href: "/makbuzlar", label: "🧿 Makbuzlar" },
  { href: "/whatsapp", label: "💬 WhatsApp" },
  { href: "/banka", label: "🏦 Banka" },
  { href: "/raporlar", label: "📊 Raporlar" },
  { href: "/ayarlar", label: "⚙️ Ayarlar" },
];

export default function Nav({ userName }: { userName: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <nav className="bg-blue-900 text-white yazdirma-gizle">
      <div className="mx-auto max-w-7xl px-4">
        <div className="flex items-center justify-between py-3">
          <Link href="/" className="text-xl font-extrabold">
            🏢 Apartman Yönetimi
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-lg sm:inline">👤 {userName}</span>
            <form action="/giris/cikis" method="post">
              <button className="rounded-lg bg-blue-700 px-4 py-2 text-lg font-bold hover:bg-blue-600">
                Çıkış
              </button>
            </form>
            <button
              className="rounded-lg bg-blue-700 px-4 py-2 text-xl font-bold lg:hidden"
              onClick={() => setOpen(!open)}
              aria-label="Menüyü aç/kapat"
            >
              ☰
            </button>
          </div>
        </div>
        <div
          className={`${open ? "flex" : "hidden"} flex-col gap-1 pb-3 lg:flex lg:flex-row lg:flex-wrap lg:gap-2`}
        >
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className={`rounded-lg px-4 py-2 text-lg font-bold ${
                pathname === l.href
                  ? "bg-white text-blue-900"
                  : "hover:bg-blue-700"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}
