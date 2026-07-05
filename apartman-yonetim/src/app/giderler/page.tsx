// Gider Takibi: kayıt formu + gider listesi + belge arşivi
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { saveUpload } from "@/lib/upload";
import { tl, tarih, GIDER_KATEGORILERI } from "@/lib/format";
import Badge from "@/components/Badge";

export const dynamic = "force-dynamic";

async function saveExpense(formData: FormData) {
  "use server";
  await requireManager();
  const documentPath = await saveUpload(formData.get("document") as File | null);
  const dateRaw = String(formData.get("date") ?? "");
  const expense = await db.expense.create({
    data: {
      title: String(formData.get("title") ?? "").trim(),
      category: String(formData.get("category") ?? "DIGER"),
      amount: Number(formData.get("amount")),
      date: dateRaw ? new Date(dateRaw) : new Date(),
      description: String(formData.get("description") ?? "") || null,
      paidBy: String(formData.get("paidBy") ?? "") || null,
      fromCash: formData.get("fromCash") === "on",
      shared: formData.get("shared") === "on",
      shopMultiplier: Number(formData.get("shopMultiplier") || 1),
      documentPath,
    },
  });
  await logAction("OLUSTUR", "expense", expense.id, expense.title);
  revalidatePath("/giderler");
  revalidatePath("/");
  redirect("/giderler");
}

async function deleteExpense(formData: FormData) {
  "use server";
  await requireManager();
  const id = Number(formData.get("id"));
  const expense = await db.expense.delete({ where: { id } });
  // Silme işlemleri loglanır (madde 11)
  await logAction("SIL", "expense", id, `${expense.title} - ${expense.amount} TL silindi`);
  revalidatePath("/giderler");
  revalidatePath("/");
  redirect("/giderler");
}

export default async function GiderlerPage() {
  const expenses = await db.expense.findMany({ orderBy: { date: "desc" } });
  const total = expenses.reduce((s, e) => s + e.amount, 0);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">🧾 Gider Takibi</h1>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Gider ekleme formu */}
        <form action={saveExpense} className="kart space-y-3 lg:col-span-1">
          <h2 className="text-2xl font-extrabold">➕ Yeni Gider</h2>
          <div>
            <label className="etiket">Gider Başlığı</label>
            <input name="title" className="girdi" required placeholder="Örn: Merdiven temizliği" />
          </div>
          <div>
            <label className="etiket">Kategori</label>
            <select name="category" className="girdi">
              {Object.entries(GIDER_KATEGORILERI).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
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
            <label className="etiket">Kim Ödedi</label>
            <input name="paidBy" className="girdi" placeholder="Örn: Yönetici" />
          </div>
          <div>
            <label className="etiket">Fatura / Fiş Görseli</label>
            <input name="document" type="file" className="girdi" accept="image/*,.pdf" />
          </div>
          <div>
            <label className="etiket">Açıklama</label>
            <textarea name="description" className="girdi" rows={2} />
          </div>
          <label className="flex items-center gap-2 text-lg font-bold">
            <input type="checkbox" name="fromCash" defaultChecked className="h-6 w-6" />
            Kasadan ödendi
          </label>
          <label className="flex items-center gap-2 text-lg font-bold">
            <input type="checkbox" name="shared" defaultChecked className="h-6 w-6" />
            Dairelere paylaştırılacak
          </label>
          <div>
            <label className="etiket">Dükkan Katsayısı (paylaşımda)</label>
            <input name="shopMultiplier" type="number" step="0.1" defaultValue={1} className="girdi" />
          </div>
          <button className="buton-yesil w-full">💾 Gideri Kaydet</button>
        </form>

        {/* Gider listesi */}
        <div className="space-y-4 lg:col-span-2">
          <div className="kart">
            <div className="text-lg font-bold text-gray-600">Toplam Gider</div>
            <div className="text-3xl font-extrabold text-red-700">{tl(total)}</div>
          </div>
          {expenses.length === 0 && (
            <div className="kart text-lg text-gray-500">Gider kaydı yok.</div>
          )}
          {expenses.map((e) => (
            <div key={e.id} className="kart">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-xl font-extrabold">{e.title}</h3>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Badge tone="bilgi">{GIDER_KATEGORILERI[e.category] ?? e.category}</Badge>
                    {e.fromCash && <Badge tone="notr">Kasadan</Badge>}
                    {e.shared && <Badge tone="notr">Paylaştırılacak</Badge>}
                    {!e.documentPath && <Badge tone="beklemede">Belge eksik</Badge>}
                  </div>
                  <div className="mt-2 text-lg text-gray-600">
                    {tarih(e.date)} {e.paidBy ? `· Ödeyen: ${e.paidBy}` : ""}
                  </div>
                  {e.description && (
                    <div className="text-lg text-gray-500">{e.description}</div>
                  )}
                  {e.documentPath && (
                    <a
                      href={e.documentPath}
                      target="_blank"
                      className="text-lg font-bold text-blue-700 underline"
                    >
                      📎 Belgeyi Görüntüle
                    </a>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-2xl font-extrabold text-red-700">{tl(e.amount)}</div>
                  <form action={deleteExpense} className="mt-2">
                    <input type="hidden" name="id" value={e.id} />
                    <button className="buton-kirmizi text-base">🗑️ Sil</button>
                  </form>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
