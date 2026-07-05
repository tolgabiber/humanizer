// Apartman Kararları — liste ve yeni karar formu
import Link from "next/link";
import { db } from "@/lib/db";
import { tarih } from "@/lib/format";
import Badge from "@/components/Badge";
import LegalNotice from "@/components/LegalNotice";
import { saveDecision } from "./actions";

export const dynamic = "force-dynamic";

export default async function KararlarPage() {
  const decisions = await db.decision.findMany({
    include: { votes: true },
    orderBy: { date: "desc" },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">📋 Apartman Kararları</h1>
      <LegalNotice />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Yeni karar formu */}
        <form action={saveDecision} className="kart space-y-3">
          <h2 className="text-2xl font-extrabold">➕ Yeni Karar</h2>
          <div>
            <label className="etiket">Karar Başlığı</label>
            <input name="title" className="girdi" required />
          </div>
          <div>
            <label className="etiket">Karar Tarihi</label>
            <input name="date" type="date" className="girdi" required />
          </div>
          <div>
            <label className="etiket">Toplantı Türü</label>
            <select name="meetingType" className="girdi">
              <option value="OLAGAN">Olağan Toplantı</option>
              <option value="OLAGANUSTU">Olağanüstü Toplantı</option>
            </select>
          </div>
          <div>
            <label className="etiket">Karar Metni</label>
            <textarea name="text" className="girdi" rows={5} required />
          </div>
          <div>
            <label className="etiket">Hukuki Not (KMK açısından)</label>
            <textarea
              name="legalNote"
              className="girdi"
              rows={2}
              placeholder="Örn: KMK m.20 ortak gider yükümlülüğü"
            />
          </div>
          <label className="flex items-center gap-2 text-lg font-bold">
            <input type="checkbox" name="notaryRequired" className="h-6 w-6" />
            Noter işlemi gerekebilir
          </label>
          <label className="flex items-center gap-2 text-lg font-bold">
            <input type="checkbox" name="bankRequired" className="h-6 w-6" />
            Banka işlemi gerekebilir
          </label>
          <label className="flex items-center gap-2 text-lg font-bold">
            <input type="checkbox" name="managerSigned" className="h-6 w-6" />
            Yönetici imzaladı
          </label>
          <button className="buton-mavi w-full">Kararı Kaydet</button>
        </form>

        {/* Karar listesi */}
        <div className="space-y-4 lg:col-span-2">
          {decisions.length === 0 && (
            <div className="kart text-lg text-gray-500">Kayıtlı karar yok.</div>
          )}
          {decisions.map((d) => {
            const kabul = d.votes.filter((v) => v.vote === "KABUL").length;
            const toplam = d.votes.length;
            return (
              <div key={d.id} className="kart">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link
                      href={`/kararlar/${d.id}`}
                      className="text-xl font-extrabold text-blue-700 underline"
                    >
                      {d.title}
                    </Link>
                    <div className="text-lg text-gray-500">{tarih(d.date)}</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Badge tone="bilgi">
                        {d.meetingType === "OLAGAN" ? "Olağan" : "Olağanüstü"}
                      </Badge>
                      <Badge tone={kabul > toplam / 2 ? "odendi" : "beklemede"}>
                        {kabul}/{toplam} kabul
                      </Badge>
                      {d.notaryRequired && <Badge tone="beklemede">Noter gerekebilir</Badge>}
                      {d.bankRequired && <Badge tone="bilgi">Banka işlemi</Badge>}
                      {!d.whatsappSent && <Badge tone="borc">Duyuru gönderilmedi</Badge>}
                      {d.managerSigned ? (
                        <Badge tone="odendi">İmzalı</Badge>
                      ) : (
                        <Badge tone="beklemede">İmza bekliyor</Badge>
                      )}
                    </div>
                  </div>
                  <Link href={`/kararlar/${d.id}`} className="buton-gri">
                    Detay →
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
