// Makbuz Modülü — makbuz listesi ve makbuzu kesilmemiş ödemeler
import Link from "next/link";
import { db } from "@/lib/db";
import { tl, tarih, bolumAdi, ODEME_YONTEMLERI } from "@/lib/format";
import Badge from "@/components/Badge";
import { createReceiptAction } from "../aidat/actions";

export const dynamic = "force-dynamic";

export default async function MakbuzlarPage() {
  const [receipts, paymentsWithoutReceipt] = await Promise.all([
    db.receipt.findMany({
      include: { unit: true },
      orderBy: { createdAt: "desc" },
    }),
    db.payment.findMany({
      where: { receipt: null },
      include: { unit: { include: { residents: true } } },
      orderBy: { date: "desc" },
    }),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">🧿 Makbuzlar</h1>

      {paymentsWithoutReceipt.length > 0 && (
        <div className="kart">
          <h2 className="mb-3 text-2xl font-extrabold text-orange-700">
            ⚠️ Makbuzu Kesilmemiş Ödemeler ({paymentsWithoutReceipt.length})
          </h2>
          <ul className="divide-y">
            {paymentsWithoutReceipt.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-lg">
                <span className="font-bold">
                  {bolumAdi(p.unit)} — {p.unit.residents.find((r) => r.active)?.name ?? "-"}
                </span>
                <span>{tarih(p.date)}</span>
                <span className="font-extrabold">{tl(p.amount)}</span>
                <form action={createReceiptAction}>
                  <input type="hidden" name="paymentId" value={p.id} />
                  <button className="buton-mavi text-base">🧾 Makbuz Kes</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {receipts.length === 0 && (
          <div className="kart text-lg text-gray-500">Henüz makbuz yok.</div>
        )}
        {receipts.map((r) => (
          <div key={r.id} className={`kart ${r.cancelled ? "opacity-60" : ""}`}>
            <div className="flex items-start justify-between">
              <div className="text-xl font-extrabold">{r.number}</div>
              {r.cancelled ? (
                <Badge tone="borc">İptal</Badge>
              ) : (
                <Badge tone="odendi">Geçerli</Badge>
              )}
            </div>
            <div className="mt-2 space-y-1 text-lg">
              <div><b>{r.payerName}</b> — {bolumAdi(r.unit)}</div>
              <div>{tarih(r.date)}</div>
              <div className="text-2xl font-extrabold text-green-700">{tl(r.amount)}</div>
              <div className="text-base text-gray-500">
                {ODEME_YONTEMLERI[r.method] ?? r.method}
              </div>
            </div>
            <Link href={`/makbuzlar/${r.id}`} className="buton-gri mt-3 w-full">
              📄 Görüntüle / PDF
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
