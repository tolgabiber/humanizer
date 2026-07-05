// Banka / IBAN Modülü: hesap bilgisi, dekont yükleme, onay ve kişi eşleştirme
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { saveUpload } from "@/lib/upload";
import { tl, tarih, bolumAdi } from "@/lib/format";
import Badge from "@/components/Badge";

export const dynamic = "force-dynamic";

async function saveAccount(formData: FormData) {
  "use server";
  await requireManager();
  const id = Number(formData.get("id") || 0);
  const data = {
    name: String(formData.get("name") ?? "").trim(),
    bankName: String(formData.get("bankName") ?? "").trim(),
    iban: String(formData.get("iban") ?? "").trim(),
    descriptionFormat: String(formData.get("descriptionFormat") ?? "") || null,
  };
  if (id) {
    await db.bankAccount.update({ where: { id }, data });
  } else {
    await db.bankAccount.create({ data });
  }
  await logAction("GUNCELLE", "bank_account", id);
  revalidatePath("/banka");
  redirect("/banka");
}

async function saveTransaction(formData: FormData) {
  "use server";
  await requireManager();
  const dekontPath = await saveUpload(formData.get("dekont") as File | null);
  const dateRaw = String(formData.get("date") ?? "");
  const matched = formData.get("matchedUnitId");
  const tx = await db.bankTransaction.create({
    data: {
      accountId: Number(formData.get("accountId")),
      amount: Number(formData.get("amount")),
      date: dateRaw ? new Date(dateRaw) : new Date(),
      description: String(formData.get("description") ?? "") || null,
      matchedUnitId: matched ? Number(matched) : null,
      dekontPath,
      status: "BEKLIYOR",
    },
  });
  await logAction("OLUSTUR", "bank_transaction", tx.id);
  revalidatePath("/banka");
  revalidatePath("/");
  redirect("/banka");
}

async function updateTransactionStatus(formData: FormData) {
  "use server";
  await requireManager();
  const id = Number(formData.get("id"));
  const status = String(formData.get("status"));
  const matched = formData.get("matchedUnitId");
  await db.bankTransaction.update({
    where: { id },
    data: {
      status,
      matchedUnitId: matched ? Number(matched) : undefined,
    },
  });
  await logAction("GUNCELLE", "bank_transaction", id, `Durum: ${status}`);
  revalidatePath("/banka");
  revalidatePath("/");
  redirect("/banka");
}

export default async function BankaPage() {
  const [account, transactions, units] = await Promise.all([
    db.bankAccount.findFirst({ where: { active: true } }),
    db.bankTransaction.findMany({
      include: { matchedUnit: { include: { residents: true } } },
      orderBy: { date: "desc" },
    }),
    db.unit.findMany({
      where: { active: true },
      include: { residents: { where: { active: true } } },
      orderBy: { id: "asc" },
    }),
  ]);

  // Aynı gün aynı tutar çakışma kontrolü
  const dupKeys = new Set<string>();
  const seen = new Set<string>();
  for (const t of transactions) {
    const key = `${new Date(t.date).toDateString()}-${t.amount}`;
    if (seen.has(key)) dupKeys.add(key);
    seen.add(key);
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">🏦 Banka / IBAN</h1>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Hesap bilgisi */}
        <form action={saveAccount} className="kart space-y-3">
          <h2 className="text-2xl font-extrabold">🏛️ Apartman Banka Hesabı</h2>
          <input type="hidden" name="id" value={account?.id ?? 0} />
          <div>
            <label className="etiket">Hesap Adı</label>
            <input name="name" className="girdi" defaultValue={account?.name ?? ""} required />
          </div>
          <div>
            <label className="etiket">Banka Adı</label>
            <input name="bankName" className="girdi" defaultValue={account?.bankName ?? ""} required />
          </div>
          <div>
            <label className="etiket">IBAN</label>
            <input name="iban" className="girdi font-mono" defaultValue={account?.iban ?? ""} required />
          </div>
          <div>
            <label className="etiket">Beklenen Açıklama Formatı</label>
            <input
              name="descriptionFormat"
              className="girdi"
              defaultValue={account?.descriptionFormat ?? ""}
              placeholder="Daire [No] [Ay] aidatı"
            />
          </div>
          <div className="hukuki-uyari">
            ⚖️ Apartman adına banka hesabı açılması ve işlem yetkisi için kat
            malikleri kurulu kararı ve imza sirküleri gerekebilir. Bankanızdan
            teyit alınız.
          </div>
          <button className="buton-mavi w-full">💾 Kaydet</button>
        </form>

        {/* Yeni banka hareketi / dekont */}
        <form action={saveTransaction} className="kart space-y-3">
          <h2 className="text-2xl font-extrabold">➕ Banka Hareketi / Dekont Ekle</h2>
          <input type="hidden" name="accountId" value={account?.id ?? 0} />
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
            <label className="etiket">Açıklama (dekonttaki)</label>
            <input name="description" className="girdi" placeholder="Daire 5 Mart aidatı" />
          </div>
          <div>
            <label className="etiket">Kişi / Bölüm Eşleştir</label>
            <select name="matchedUnitId" className="girdi">
              <option value="">Henüz eşleşmedi</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {bolumAdi(u)} — {u.residents[0]?.name ?? ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="etiket">Dekont Görseli</label>
            <input name="dekont" type="file" className="girdi" accept="image/*,.pdf" />
          </div>
          <button className="buton-yesil w-full">💾 Kaydet (Onaya Düşer)</button>
        </form>
      </div>

      {/* Hareket listesi */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">📑 Banka Hareketleri</h2>
        {transactions.length === 0 && (
          <p className="text-lg text-gray-500">Hareket yok.</p>
        )}
        <div className="space-y-3">
          {transactions.map((t) => {
            const key = `${new Date(t.date).toDateString()}-${t.amount}`;
            return (
              <div key={t.id} className="rounded-xl border-2 border-gray-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xl font-extrabold">{tl(t.amount)}</div>
                    <div className="text-lg text-gray-600">{tarih(t.date)}</div>
                    <div className="text-lg">
                      {t.description || (
                        <span className="font-bold text-orange-700">⚠️ Açıklama eksik</span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2">
                      {t.status === "ONAYLANDI" && <Badge tone="odendi">Onaylandı</Badge>}
                      {t.status === "BEKLIYOR" && <Badge tone="beklemede">Onay Bekliyor</Badge>}
                      {t.status === "REDDEDILDI" && <Badge tone="borc">Reddedildi</Badge>}
                      {t.matchedUnit ? (
                        <Badge tone="bilgi">
                          {bolumAdi(t.matchedUnit)} — {t.matchedUnit.residents.find((r) => r.active)?.name ?? ""}
                        </Badge>
                      ) : (
                        <Badge tone="beklemede">Eşleşmedi</Badge>
                      )}
                      {dupKeys.has(key) && (
                        <Badge tone="borc">⚠️ Aynı gün aynı tutar — çakışma olabilir</Badge>
                      )}
                    </div>
                    {t.dekontPath && (
                      <a href={t.dekontPath} target="_blank" className="text-lg font-bold text-blue-700 underline">
                        📎 Dekontu Görüntüle
                      </a>
                    )}
                  </div>
                  {t.status === "BEKLIYOR" && (
                    <form action={updateTransactionStatus} className="flex flex-col gap-2">
                      <input type="hidden" name="id" value={t.id} />
                      <select name="matchedUnitId" className="girdi" defaultValue={t.matchedUnitId ?? ""}>
                        <option value="">Eşleştir...</option>
                        {units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {bolumAdi(u)} — {u.residents[0]?.name ?? ""}
                          </option>
                        ))}
                      </select>
                      <div className="flex gap-2">
                        <button name="status" value="ONAYLANDI" className="buton-yesil text-base">
                          ✅ Onayla
                        </button>
                        <button name="status" value="REDDEDILDI" className="buton-kirmizi text-base">
                          ❌ Reddet
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-base text-gray-500">
          Not: Onaylanan banka hareketi otomatik ödeme oluşturmaz; tahsilatı
          "Aidat" ekranından ödeme olarak kaydedin. Banka masraflarını "Giderler"
          ekranından Banka Masrafı kategorisiyle ekleyin.
        </p>
      </div>
    </div>
  );
}
