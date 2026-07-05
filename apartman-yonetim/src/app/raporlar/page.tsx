// Raporlama: özet raporlar + Excel (CSV) / PDF (yazdır) dışa aktarım
import { db } from "@/lib/db";
import { getUnitBalances, getMonthlySeries, getCashSummary } from "@/lib/balance";
import { tl, tarih, bolumAdi, GIDER_KATEGORILERI } from "@/lib/format";
import PrintButton from "@/components/PrintButton";
import Badge from "@/components/Badge";

export const dynamic = "force-dynamic";

export default async function RaporlarPage() {
  const [balances, series, cash, expenses, payments, decisions, waCount, txs] =
    await Promise.all([
      getUnitBalances(),
      getMonthlySeries(),
      getCashSummary(),
      db.expense.findMany(),
      db.payment.findMany({
        include: { unit: { include: { residents: true } } },
        orderBy: { date: "desc" },
        take: 50,
      }),
      db.decision.findMany({ orderBy: { date: "desc" } }),
      db.whatsappMessage.count(),
      db.bankTransaction.findMany({ include: { matchedUnit: true } }),
    ]);

  const debtors = balances.filter((b) => b.balance > 0);
  const byCategory = new Map<string, number>();
  for (const e of expenses) {
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
  }
  const matched = txs.filter((t) => t.matchedUnitId).length;

  const exportLinks = [
    { tur: "kasa-defteri", label: "Kasa Defteri" },
    { tur: "borclular", label: "Borçlu Listesi" },
    { tur: "odemeler", label: "Ödeme Geçmişi" },
    { tur: "giderler", label: "Gider Listesi" },
    { tur: "kararlar", label: "Karar Defteri Özeti" },
    { tur: "whatsapp", label: "WhatsApp Kayıtları" },
    { tur: "banka", label: "Banka/Dekont Eşleşme" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">📊 Raporlar</h1>
        <PrintButton label="🖨️ Bu Sayfayı PDF Yap" />
      </div>

      {/* Dışa aktarım */}
      <div className="kart yazdirma-gizle">
        <h2 className="mb-3 text-2xl font-extrabold">⬇️ Excel (CSV) Dışa Aktar</h2>
        <div className="flex flex-wrap gap-2">
          {exportLinks.map((l) => (
            <a key={l.tur} href={`/raporlar/disa-aktar?tur=${l.tur}`} className="buton-gri text-base">
              📄 {l.label}
            </a>
          ))}
        </div>
        <p className="mt-2 text-base text-gray-500">
          CSV dosyaları Excel ile doğrudan açılır (Türkçe karakter destekli).
        </p>
      </div>

      {/* Kasa özeti */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="kart border-l-8 border-green-500">
          <div className="text-lg font-bold text-gray-600">Toplam Gelir</div>
          <div className="text-3xl font-extrabold text-green-700">{tl(cash.totalIncome)}</div>
        </div>
        <div className="kart border-l-8 border-red-500">
          <div className="text-lg font-bold text-gray-600">Toplam Gider</div>
          <div className="text-3xl font-extrabold text-red-700">{tl(cash.totalExpense)}</div>
        </div>
        <div className="kart border-l-8 border-blue-500">
          <div className="text-lg font-bold text-gray-600">Kasa Bakiyesi</div>
          <div className="text-3xl font-extrabold text-blue-700">{tl(cash.cash)}</div>
        </div>
      </div>

      {/* Borçlu listesi */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold text-red-700">📕 Borçlu Listesi</h2>
        {debtors.length === 0 ? (
          <p className="text-lg font-bold text-green-700">🎉 Borçlu yok!</p>
        ) : (
          <table className="w-full text-lg">
            <thead>
              <tr className="border-b-2 text-left">
                <th className="py-2">Bölüm</th>
                <th>Malik/Kiracı</th>
                <th className="text-right">Tahakkuk</th>
                <th className="text-right">Ödenen</th>
                <th className="text-right">Borç</th>
              </tr>
            </thead>
            <tbody>
              {debtors.map((b) => (
                <tr key={b.unitId} className="border-b">
                  <td className="py-2 font-bold">
                    {b.type === "DUKKAN" ? "Dükkan" : `Daire ${b.no}`}
                  </td>
                  <td>{b.residentName}</td>
                  <td className="text-right">{tl(b.charged)}</td>
                  <td className="text-right">{tl(b.paid)}</td>
                  <td className="text-right font-extrabold text-red-700">{tl(b.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Aylık gelir-gider */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">📆 Aylık Gelir-Gider Raporu</h2>
        <table className="w-full text-lg">
          <thead>
            <tr className="border-b-2 text-left">
              <th className="py-2">Ay</th>
              <th className="text-right">Gelir</th>
              <th className="text-right">Gider</th>
              <th className="text-right">Fark</th>
            </tr>
          </thead>
          <tbody>
            {series.map((s) => (
              <tr key={s.key} className="border-b">
                <td className="py-2 font-bold">{s.key}</td>
                <td className="text-right text-green-700">{tl(s.income)}</td>
                <td className="text-right text-red-700">{tl(s.expense)}</td>
                <td className={`text-right font-extrabold ${s.income - s.expense >= 0 ? "text-green-700" : "text-red-700"}`}>
                  {tl(s.income - s.expense)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Gider kategori analizi */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">🧾 Gider Kategorisi Analizi</h2>
        <div className="space-y-2">
          {[...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([cat, sum]) => {
            const pct = cash.totalExpense > 0 ? (sum / cash.totalExpense) * 100 : 0;
            return (
              <div key={cat}>
                <div className="flex justify-between text-lg font-bold">
                  <span>{GIDER_KATEGORILERI[cat] ?? cat}</span>
                  <span>{tl(sum)} (%{pct.toFixed(0)})</span>
                </div>
                <div className="h-4 rounded-full bg-gray-200">
                  <div className="h-4 rounded-full bg-red-500" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
          {byCategory.size === 0 && <p className="text-lg text-gray-500">Gider yok.</p>}
        </div>
      </div>

      {/* Diğer özetler */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="kart">
          <h2 className="mb-2 text-xl font-extrabold">📋 Karar Defteri Özeti</h2>
          <div className="text-3xl font-extrabold text-blue-700">{decisions.length}</div>
          <div className="text-lg text-gray-600">kayıtlı karar</div>
          <div className="mt-2">
            {decisions.filter((d) => !d.whatsappSent).length > 0 && (
              <Badge tone="beklemede">
                {decisions.filter((d) => !d.whatsappSent).length} karar duyurulmadı
              </Badge>
            )}
          </div>
        </div>
        <div className="kart">
          <h2 className="mb-2 text-xl font-extrabold">💬 WhatsApp Gönderimleri</h2>
          <div className="text-3xl font-extrabold text-green-700">{waCount}</div>
          <div className="text-lg text-gray-600">kayıtlı mesaj</div>
        </div>
        <div className="kart">
          <h2 className="mb-2 text-xl font-extrabold">🏦 Banka/Dekont Eşleşme</h2>
          <div className="text-3xl font-extrabold text-blue-700">
            {matched}/{txs.length}
          </div>
          <div className="text-lg text-gray-600">hareket eşleştirildi</div>
        </div>
      </div>

      {/* Son ödemeler (kasa defteri özeti) */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">📗 Son Ödemeler (Kasa Defteri)</h2>
        <table className="w-full text-lg">
          <thead>
            <tr className="border-b-2 text-left">
              <th className="py-2">Tarih</th>
              <th>Bölüm</th>
              <th>Kişi</th>
              <th className="text-right">Tutar</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className="border-b">
                <td className="py-2">{tarih(p.date)}</td>
                <td className="font-bold">{bolumAdi(p.unit)}</td>
                <td>{p.unit.residents.find((r) => r.active)?.name ?? "-"}</td>
                <td className="text-right font-extrabold text-green-700">{tl(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
