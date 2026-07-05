// Bağımsız bölüm detay ve düzenleme + ödeme geçmişi
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { tl, tarih, bolumAdi, ODEME_YONTEMLERI } from "@/lib/format";

export const dynamic = "force-dynamic";

async function updateUnit(formData: FormData) {
  "use server";
  await requireManager();
  const unitId = Number(formData.get("unitId"));
  const residentId = Number(formData.get("residentId"));

  await db.unit.update({
    where: { id: unitId },
    data: {
      coefficient: Number(formData.get("coefficient") || 1),
      notes: String(formData.get("notes") ?? "") || null,
      active: formData.get("active") === "on",
    },
  });

  const residentData = {
    name: String(formData.get("name") ?? "").trim(),
    phone: String(formData.get("phone") ?? "") || null,
    whatsapp: String(formData.get("whatsapp") ?? "") || null,
    email: String(formData.get("email") ?? "") || null,
    isOwner: formData.get("isOwner") === "on",
  };
  if (residentId) {
    await db.resident.update({ where: { id: residentId }, data: residentData });
  } else if (residentData.name) {
    await db.resident.create({ data: { ...residentData, unitId } });
  }
  await logAction("GUNCELLE", "unit", unitId, "Bölüm bilgileri güncellendi");
  revalidatePath("/daireler");
  redirect(`/daireler/${unitId}`);
}

export default async function DaireDetayPage({
  params,
}: {
  params: { id: string };
}) {
  const unit = await db.unit.findUnique({
    where: { id: Number(params.id) },
    include: {
      residents: true,
      payments: { orderBy: { date: "desc" }, include: { due: true } },
    },
  });
  if (!unit) notFound();
  const resident = unit.residents.find((r) => r.active) ?? unit.residents[0];

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">✏️ {bolumAdi(unit)} — Düzenle</h1>

      <form action={updateUnit} className="kart max-w-2xl space-y-4">
        <input type="hidden" name="unitId" value={unit.id} />
        <input type="hidden" name="residentId" value={resident?.id ?? ""} />
        <div>
          <label className="etiket">Malik / Kiracı Adı</label>
          <input name="name" className="girdi" defaultValue={resident?.name ?? ""} required />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="etiket">Telefon</label>
            <input name="phone" className="girdi" defaultValue={resident?.phone ?? ""} placeholder="0532 000 00 00" />
          </div>
          <div>
            <label className="etiket">WhatsApp Numarası</label>
            <input name="whatsapp" className="girdi" defaultValue={resident?.whatsapp ?? ""} placeholder="0532 000 00 00" />
          </div>
        </div>
        <div>
          <label className="etiket">E-posta</label>
          <input name="email" type="email" className="girdi" defaultValue={resident?.email ?? ""} />
        </div>
        <div>
          <label className="etiket">Aidat Katsayısı (dükkan için genelde 2)</label>
          <input name="coefficient" type="number" step="0.1" className="girdi" defaultValue={unit.coefficient} />
        </div>
        <div>
          <label className="etiket">Notlar</label>
          <textarea name="notes" className="girdi" rows={2} defaultValue={unit.notes ?? ""} />
        </div>
        <div className="flex gap-6 text-lg font-bold">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="isOwner" defaultChecked={resident?.isOwner ?? true} className="h-6 w-6" />
            Malik (işaretli değilse kiracı)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="active" defaultChecked={unit.active} className="h-6 w-6" />
            Aktif
          </label>
        </div>
        <button className="buton-yesil w-full">💾 Kaydet</button>
      </form>

      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">💰 Ödeme Geçmişi</h2>
        {unit.payments.length === 0 && (
          <p className="text-lg text-gray-500">Ödeme kaydı yok.</p>
        )}
        <ul className="divide-y">
          {unit.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-lg">
              <span className="font-bold">{tarih(p.date)}</span>
              <span>
                {p.due
                  ? p.due.type === "TEK_SEFERLIK"
                    ? "Tek seferlik"
                    : `${p.due.year}/${p.due.month}`
                  : "Genel"}
              </span>
              <span>{ODEME_YONTEMLERI[p.method] ?? p.method}</span>
              <span className="font-extrabold text-green-700">{tl(p.amount)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
