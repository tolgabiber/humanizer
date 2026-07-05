// Aidat ve Tahsilat Takibi
// Üstte Excel benzeri yıllık takip tablosu, altta aidat tanımlama ve ödeme formu.
import Link from "next/link";
import { db } from "@/lib/db";
import { dueAmountForUnit } from "@/lib/balance";
import { tl, ayAdi, AYLAR, bolumAdi, ODEME_YONTEMLERI } from "@/lib/format";
import { saveDue, saveOneTimeDue, savePayment } from "./actions";

export const dynamic = "force-dynamic";

export default async function AidatPage({
  searchParams,
}: {
  searchParams: { yil?: string };
}) {
  const year = Number(searchParams.yil) || new Date().getFullYear();
  const [units, dues, payments, allYears] = await Promise.all([
    db.unit.findMany({
      where: { active: true },
      include: { residents: { where: { active: true } } },
      orderBy: { id: "asc" },
    }),
    db.monthlyDue.findMany({ where: { year }, orderBy: { month: "asc" } }),
    db.payment.findMany({ include: { due: true } }),
    db.monthlyDue.findMany({ select: { year: true }, distinct: ["year"] }),
  ]);

  const monthlyDues = dues.filter((d) => d.type === "AYLIK");
  const oneTimeDues = dues.filter((d) => d.type === "TEK_SEFERLIK");
  const years = [...new Set([...allYears.map((y) => y.year), new Date().getFullYear()])].sort();

  // Bölüm + aidat bazında ödenen tutar
  const paidFor = (unitId: number, dueId: number) =>
    payments
      .filter((p) => p.unitId === unitId && p.dueId === dueId)
      .reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold">💰 Aidat Takibi — {year}</h1>
        <div className="flex gap-2">
          {years.map((y) => (
            <Link
              key={y}
              href={`/aidat?yil=${y}`}
              className={y === year ? "buton-mavi" : "buton-gri"}
            >
              {y}
            </Link>
          ))}
        </div>
      </div>

      {/* Excel benzeri yıllık takip tablosu */}
      <div className="kart overflow-x-auto">
        <h2 className="mb-3 text-2xl font-extrabold">📅 Yıllık Takip Tablosu (Excel Görünümü)</h2>
        <table className="w-full border-collapse text-base">
          <thead>
            <tr>
              <th className="border-2 border-gray-300 bg-gray-200 p-2 text-left font-extrabold">
                Bölüm / Ay
              </th>
              {AYLAR.map((ay, i) => {
                const due = monthlyDues.find((d) => d.month === i + 1);
                return (
                  <th key={ay} className="border-2 border-gray-300 bg-gray-200 p-2 font-extrabold">
                    {ay.slice(0, 3)}
                    <div className="text-sm font-semibold text-gray-500">
                      {due && due.amountDaire > 0 ? `${due.amountDaire}/${due.amountDukkan}` : "-"}
                    </div>
                  </th>
                );
              })}
              {oneTimeDues.map((d) => (
                <th key={d.id} className="border-2 border-gray-300 bg-yellow-100 p-2 font-extrabold">
                  Ek
                  <div className="text-sm font-semibold text-gray-500">
                    {d.amountDaire}/{d.amountDukkan}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {units.map((u) => (
              <tr key={u.id}>
                <td className="border-2 border-gray-300 p-2 font-extrabold">
                  {bolumAdi(u)}
                  <div className="text-sm font-semibold text-gray-500">
                    {u.residents[0]?.name ?? "-"}
                  </div>
                </td>
                {AYLAR.map((_, i) => {
                  const due = monthlyDues.find((d) => d.month === i + 1);
                  if (!due || due.amountDaire === 0) {
                    return (
                      <td key={i} className="border-2 border-gray-300 bg-gray-50 p-2 text-center text-gray-400">
                        -
                      </td>
                    );
                  }
                  const expected = dueAmountForUnit(due, u);
                  const paid = paidFor(u.id, due.id);
                  const full = paid >= expected;
                  const partial = paid > 0 && paid < expected;
                  return (
                    <td
                      key={i}
                      className={`border-2 border-gray-300 p-2 text-center font-bold ${
                        full
                          ? "bg-green-100 text-green-800"
                          : partial
                            ? "bg-orange-100 text-orange-800"
                            : "bg-red-100 text-red-800"
                      }`}
                      title={`Beklenen: ${tl(expected)} / Ödenen: ${tl(paid)}`}
                    >
                      {full ? "✓" : partial ? paid : "✗"}
                    </td>
                  );
                })}
                {oneTimeDues.map((d) => {
                  const expected = dueAmountForUnit(d, u);
                  const paid = paidFor(u.id, d.id);
                  const full = paid >= expected;
                  return (
                    <td
                      key={d.id}
                      className={`border-2 border-gray-300 p-2 text-center font-bold ${
                        full ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                      }`}
                    >
                      {full ? "✓" : "✗"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-base font-semibold text-gray-500">
          ✓ Ödendi (yeşil) · Rakam: kısmi ödeme (turuncu) · ✗ Ödenmedi (kırmızı) ·
          Başlıktaki rakamlar: daire/dükkan aidatı
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Aylık aidat tanımlama */}
        <form action={saveDue} className="kart space-y-3">
          <h2 className="text-2xl font-extrabold">➕ Aylık Aidat Tanımla</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="etiket">Yıl</label>
              <input name="year" type="number" className="girdi" defaultValue={year} required />
            </div>
            <div>
              <label className="etiket">Ay</label>
              <select name="month" className="girdi" required>
                {AYLAR.map((ay, i) => (
                  <option key={i} value={i + 1}>{ay}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="etiket">Daire (TL)</label>
              <input name="amountDaire" type="number" step="0.01" className="girdi" required />
            </div>
            <div>
              <label className="etiket">Dükkan (TL)</label>
              <input name="amountDukkan" type="number" step="0.01" className="girdi" required />
            </div>
          </div>
          <div>
            <label className="etiket">Son Ödeme Tarihi</label>
            <input name="dueDate" type="date" className="girdi" />
          </div>
          <div>
            <label className="etiket">Açıklama</label>
            <input name="description" className="girdi" />
          </div>
          <button className="buton-mavi w-full">Kaydet</button>
        </form>

        {/* Tek seferlik ek ödeme */}
        <form action={saveOneTimeDue} className="kart space-y-3">
          <h2 className="text-2xl font-extrabold">⚡ Tek Seferlik Ek Ödeme</h2>
          <div>
            <label className="etiket">Yıl</label>
            <input name="year" type="number" className="girdi" defaultValue={year} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="etiket">Daire (TL)</label>
              <input name="amountDaire" type="number" step="0.01" className="girdi" required />
            </div>
            <div>
              <label className="etiket">Dükkan (TL)</label>
              <input name="amountDukkan" type="number" step="0.01" className="girdi" required />
            </div>
          </div>
          <div>
            <label className="etiket">Açıklama</label>
            <input name="description" className="girdi" placeholder="Örn: Çatı onarımı katkısı" />
          </div>
          <button className="buton-mavi w-full">Kaydet</button>
        </form>

        {/* Ödeme kaydı */}
        <form action={savePayment} className="kart space-y-3">
          <h2 className="text-2xl font-extrabold">✅ Ödeme Kaydet</h2>
          <div>
            <label className="etiket">Bağımsız Bölüm</label>
            <select name="unitId" className="girdi" required>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {bolumAdi(u)} — {u.residents[0]?.name ?? ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="etiket">Hangi Aidat İçin</label>
            <select name="dueId" className="girdi">
              <option value="">Genel (aidat seçmeden)</option>
              {dues.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.type === "TEK_SEFERLIK"
                    ? `${d.year} Tek Seferlik`
                    : `${ayAdi(d.month)} ${d.year}`}{" "}
                  ({d.amountDaire}/{d.amountDukkan} TL)
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="etiket">Tutar (TL)</label>
              <input name="amount" type="number" step="0.01" className="girdi" required />
            </div>
            <div>
              <label className="etiket">Tarih</label>
              <input name="date" type="date" className="girdi" />
            </div>
          </div>
          <div>
            <label className="etiket">Ödeme Şekli</label>
            <select name="method" className="girdi">
              {Object.entries(ODEME_YONTEMLERI).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="etiket">Açıklama</label>
            <input name="description" className="girdi" placeholder="Örn: kısmi ödeme" />
          </div>
          <label className="flex items-center gap-2 text-lg font-bold">
            <input type="checkbox" name="createReceipt" defaultChecked className="h-6 w-6" />
            Otomatik makbuz kes
          </label>
          <p className="text-base text-gray-500">
            Kısmi veya fazla ödeme girilebilir; bakiye otomatik hesaplanır.
          </p>
          <button className="buton-yesil w-full">Ödemeyi Kaydet</button>
        </form>
      </div>
    </div>
  );
}
