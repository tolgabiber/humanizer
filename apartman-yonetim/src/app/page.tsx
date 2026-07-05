// Ana Panel (Dashboard)
import Link from "next/link";
import { db } from "@/lib/db";
import {
  getCashSummary,
  getMonthlyStatus,
  getMonthlySeries,
  getUnitBalances,
} from "@/lib/balance";
import { getAlerts } from "@/lib/alerts";
import { tl, tarih, ayAdi, bolumAdi } from "@/lib/format";
import StatCard from "@/components/StatCard";
import Badge from "@/components/Badge";
import BarChart from "@/components/BarChart";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  const [cash, monthly, balances, series, alerts, decisions, waMessages, pendingTx] =
    await Promise.all([
      getCashSummary(),
      getMonthlyStatus(year, month),
      getUnitBalances(),
      getMonthlySeries(),
      getAlerts(),
      db.decision.findMany({ orderBy: { date: "desc" }, take: 3 }),
      db.whatsappMessage.findMany({ orderBy: { createdAt: "desc" }, take: 3 }),
      db.bankTransaction.findMany({
        where: { status: "BEKLIYOR" },
        include: { matchedUnit: true },
        orderBy: { date: "desc" },
        take: 5,
      }),
    ]);

  const overdue = balances.filter((b) => b.balance > 0);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">
        Ana Panel — {ayAdi(month)} {year}
      </h1>

      {/* Özet kartları */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Toplam Tahsilat" value={tl(cash.totalIncome)} color="yesil" />
        <StatCard title="Toplam Gider" value={tl(cash.totalExpense)} color="kirmizi" />
        <StatCard
          title="Kasa Bakiyesi"
          value={tl(cash.cash)}
          color={cash.cash >= 0 ? "mavi" : "kirmizi"}
        />
        <StatCard
          title="Geciken Borç Toplamı"
          value={tl(overdue.reduce((s, b) => s + b.balance, 0))}
          color="turuncu"
          sub={`${overdue.length} bağımsız bölüm`}
        />
      </div>

      {/* Kritik uyarılar */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">⚠️ Kritik Uyarılar</h2>
        <div className="space-y-2">
          {alerts.slice(0, 8).map((a, i) => (
            <Link
              key={i}
              href={a.link ?? "#"}
              className={`block rounded-xl p-3 text-lg font-semibold ${
                a.level === "KRITIK"
                  ? "bg-red-100 text-red-900"
                  : a.level === "UYARI"
                    ? "bg-orange-100 text-orange-900"
                    : a.level === "HUKUKI"
                      ? "bg-yellow-100 text-yellow-900"
                      : "bg-blue-100 text-blue-900"
              }`}
            >
              {a.text}
            </Link>
          ))}
        </div>
      </div>

      {/* Bu ay ödeyen / ödemeyen */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="kart">
          <h2 className="mb-3 text-2xl font-extrabold text-green-700">
            ✅ Bu Ay Ödeyenler ({monthly.paidUnits.length})
          </h2>
          {monthly.due ? (
            monthly.paidUnits.length > 0 ? (
              <ul className="space-y-2">
                {monthly.paidUnits.map((u) => (
                  <li key={u.id} className="flex items-center justify-between text-lg font-semibold">
                    <span>
                      {bolumAdi(u)} — {u.residents[0]?.name ?? "-"}
                    </span>
                    <Badge tone="odendi">Ödendi</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-lg text-gray-500">Bu ay henüz ödeme yok.</p>
            )
          ) : (
            <p className="text-lg font-semibold text-orange-700">
              Bu ay için aidat tanımlanmadı.{" "}
              <Link href="/aidat" className="underline">Aidat tanımla →</Link>
            </p>
          )}
        </div>
        <div className="kart">
          <h2 className="mb-3 text-2xl font-extrabold text-red-700">
            ❌ Bu Ay Ödemeyenler ({monthly.due ? monthly.unpaidUnits.length : "-"})
          </h2>
          {monthly.due ? (
            <ul className="space-y-2">
              {monthly.unpaidUnits.map((u) => (
                <li key={u.id} className="flex items-center justify-between text-lg font-semibold">
                  <span>
                    {bolumAdi(u)} — {u.residents[0]?.name ?? "-"}
                  </span>
                  <Badge tone="borc">Ödemedi</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-lg text-gray-500">Aidat tanımlanınca listelenecek.</p>
          )}
        </div>
      </div>

      {/* Daire/dükkan bazlı bakiye */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">🏠 Daire / Dükkan Bazlı Bakiye</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {balances.map((b) => (
            <div
              key={b.unitId}
              className={`rounded-xl border-2 p-4 ${
                b.balance > 0
                  ? "border-red-300 bg-red-50"
                  : "border-green-300 bg-green-50"
              }`}
            >
              <div className="text-lg font-extrabold">
                {b.type === "DUKKAN" ? "Dükkan" : `Daire ${b.no}`}
              </div>
              <div className="text-base font-semibold text-gray-600">{b.residentName}</div>
              <div
                className={`text-xl font-extrabold ${
                  b.balance > 0 ? "text-red-700" : "text-green-700"
                }`}
              >
                {b.balance > 0
                  ? `Borç: ${tl(b.balance)}`
                  : b.balance < 0
                    ? `Fazla ödeme: ${tl(-b.balance)}`
                    : "Borcu yok"}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Grafik */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">📊 Aylık Gelir-Gider Grafiği</h2>
        <BarChart data={series} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Son kararlar */}
        <div className="kart">
          <h2 className="mb-3 text-2xl font-extrabold">📋 Son Kararlar</h2>
          {decisions.length === 0 && <p className="text-lg text-gray-500">Karar yok.</p>}
          <ul className="space-y-2">
            {decisions.map((d) => (
              <li key={d.id}>
                <Link href={`/kararlar/${d.id}`} className="text-lg font-bold text-blue-700 underline">
                  {d.title}
                </Link>
                <div className="text-base text-gray-500">{tarih(d.date)}</div>
              </li>
            ))}
          </ul>
        </div>
        {/* Son WhatsApp bildirimleri */}
        <div className="kart">
          <h2 className="mb-3 text-2xl font-extrabold">💬 Son WhatsApp Bildirimleri</h2>
          {waMessages.length === 0 && (
            <p className="text-lg text-gray-500">Henüz mesaj kaydı yok.</p>
          )}
          <ul className="space-y-2">
            {waMessages.map((m) => (
              <li key={m.id} className="text-lg">
                <b>{m.recipient}</b>
                <div className="truncate text-base text-gray-500">{m.body}</div>
              </li>
            ))}
          </ul>
        </div>
        {/* Banka hareketi bekleyen ödemeler */}
        <div className="kart">
          <h2 className="mb-3 text-2xl font-extrabold">🏦 Onay Bekleyen Banka Ödemeleri</h2>
          {pendingTx.length === 0 && (
            <p className="text-lg text-gray-500">Bekleyen ödeme yok.</p>
          )}
          <ul className="space-y-2">
            {pendingTx.map((t) => (
              <li key={t.id} className="flex items-center justify-between text-lg font-semibold">
                <span>
                  {t.matchedUnit ? bolumAdi(t.matchedUnit) : "Eşleşmedi"} — {tl(t.amount)}
                </span>
                <Badge tone="beklemede">Bekliyor</Badge>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
