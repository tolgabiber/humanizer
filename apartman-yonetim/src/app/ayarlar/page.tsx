// Ayarlar: şifre değiştirme ve apartman/yönetici adı
// İnternete açıldıktan sonra demo şifresinin değiştirilmesi zorunludur.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { scryptSync, randomBytes } from "crypto";
import { db } from "@/lib/db";
import { getCurrentUser, verifyPassword } from "@/lib/auth";
import { logAction } from "@/lib/audit";

export const dynamic = "force-dynamic";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

async function changePassword(formData: FormData) {
  "use server";
  const user = await getCurrentUser();
  if (!user) redirect("/giris");
  const oldPassword = String(formData.get("oldPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const newPassword2 = String(formData.get("newPassword2") ?? "");

  if (!verifyPassword(oldPassword, user.passwordHash)) {
    redirect("/ayarlar?hata=eski-sifre");
  }
  if (newPassword.length < 8) {
    redirect("/ayarlar?hata=kisa");
  }
  if (newPassword !== newPassword2) {
    redirect("/ayarlar?hata=eslesmiyor");
  }
  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: hashPassword(newPassword) },
  });
  await logAction("GUNCELLE", "user", user.id, "Şifre değiştirildi");
  redirect("/ayarlar?tamam=1");
}

async function saveNames(formData: FormData) {
  "use server";
  const user = await getCurrentUser();
  if (!user || user.role !== "YONETICI") redirect("/giris");
  const pairs: [string, string][] = [
    ["apartman_adi", String(formData.get("apartman_adi") ?? "").trim()],
    ["yonetici_adi", String(formData.get("yonetici_adi") ?? "").trim()],
  ];
  for (const [key, value] of pairs) {
    if (!value) continue;
    await db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }
  revalidatePath("/ayarlar");
  redirect("/ayarlar?tamam=1");
}

const HATALAR: Record<string, string> = {
  "eski-sifre": "Mevcut şifreniz hatalı.",
  kisa: "Yeni şifre en az 8 karakter olmalıdır.",
  eslesmiyor: "Yeni şifreler birbiriyle eşleşmiyor.",
};

export default async function AyarlarPage({
  searchParams,
}: {
  searchParams: { hata?: string; tamam?: string };
}) {
  const settings = await db.setting.findMany();
  const val = (key: string) => settings.find((s) => s.key === key)?.value ?? "";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-extrabold">⚙️ Ayarlar</h1>

      {searchParams.tamam && (
        <div className="rounded-xl border-2 border-green-400 bg-green-100 p-4 text-lg font-semibold text-green-900">
          ✅ Kaydedildi.
        </div>
      )}
      {searchParams.hata && (
        <div className="kritik-uyari">{HATALAR[searchParams.hata] ?? "Bir hata oluştu."}</div>
      )}

      <form action={changePassword} className="kart space-y-4">
        <h2 className="text-2xl font-extrabold">🔑 Şifre Değiştir</h2>
        <div className="kritik-uyari">
          Uygulamayı internete açtıysanız demo şifresini (yonetici123) mutlaka
          değiştirin!
        </div>
        <div>
          <label className="etiket">Mevcut Şifre</label>
          <input name="oldPassword" type="password" className="girdi" required />
        </div>
        <div>
          <label className="etiket">Yeni Şifre (en az 8 karakter)</label>
          <input name="newPassword" type="password" className="girdi" required minLength={8} />
        </div>
        <div>
          <label className="etiket">Yeni Şifre (tekrar)</label>
          <input name="newPassword2" type="password" className="girdi" required minLength={8} />
        </div>
        <button className="buton-kirmizi w-full">🔑 Şifreyi Değiştir</button>
      </form>

      <form action={saveNames} className="kart space-y-4">
        <h2 className="text-2xl font-extrabold">🏢 Apartman Bilgileri</h2>
        <div>
          <label className="etiket">Apartman Adı</label>
          <input name="apartman_adi" className="girdi" defaultValue={val("apartman_adi")} />
        </div>
        <div>
          <label className="etiket">Yönetici Adı (makbuzlarda görünür)</label>
          <input name="yonetici_adi" className="girdi" defaultValue={val("yonetici_adi")} />
        </div>
        <button className="buton-mavi w-full">💾 Kaydet</button>
      </form>
    </div>
  );
}
