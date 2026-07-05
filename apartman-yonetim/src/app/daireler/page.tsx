// Bağımsız Bölüm Takibi — sade kart görünümü
import Link from "next/link";
import { db } from "@/lib/db";
import { getUnitBalances } from "@/lib/balance";
import { tl, bolumAdi } from "@/lib/format";
import Badge from "@/components/Badge";

export const dynamic = "force-dynamic";

export default async function DairelerPage() {
  const [units, balances] = await Promise.all([
    db.unit.findMany({
      include: { residents: true },
      orderBy: { id: "asc" },
    }),
    getUnitBalances(),
  ]);
  const balanceMap = new Map(balances.map((b) => [b.unitId, b.balance]));

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">🚪 Bağımsız Bölümler</h1>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {units.map((u) => {
          const balance = balanceMap.get(u.id) ?? 0;
          const resident = u.residents.find((r) => r.active);
          return (
            <div key={u.id} className={`kart ${!u.active ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between">
                <h2 className="text-2xl font-extrabold">{bolumAdi(u)}</h2>
                <div className="flex gap-2">
                  <Badge tone={u.active ? "bilgi" : "notr"}>
                    {u.active ? "Aktif" : "Pasif"}
                  </Badge>
                </div>
              </div>
              <div className="mt-2 space-y-1 text-lg">
                <div><b>Malik/Kiracı:</b> {resident?.name ?? "-"}</div>
                <div><b>Telefon:</b> {resident?.phone ?? "-"}</div>
                <div><b>WhatsApp:</b> {resident?.whatsapp ?? "-"}</div>
                <div><b>E-posta:</b> {resident?.email ?? "-"}</div>
                <div><b>Aidat katsayısı:</b> {u.coefficient}</div>
                {u.notes && <div><b>Not:</b> {u.notes}</div>}
              </div>
              <div className="mt-3">
                {balance > 0 ? (
                  <Badge tone="borc">Borç: {tl(balance)}</Badge>
                ) : balance < 0 ? (
                  <Badge tone="bilgi">Alacak: {tl(-balance)}</Badge>
                ) : (
                  <Badge tone="odendi">Borcu yok</Badge>
                )}
              </div>
              <Link href={`/daireler/${u.id}`} className="buton-gri mt-4 w-full">
                ✏️ Düzenle / Detay
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
