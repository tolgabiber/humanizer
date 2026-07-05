// Giriş ekranı
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { verifyPassword, signSession, SESSION_COOKIE } from "@/lib/auth";
import { logAction } from "@/lib/audit";

async function login(formData: FormData) {
  "use server";
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const user = await db.user.findUnique({ where: { username } });
  if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
    redirect("/giris?hata=1");
  }
  cookies().set(SESSION_COOKIE, signSession(user.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30, // 30 gün
  });
  await logAction("GIRIS", "user", user.id, `${user.username} giriş yaptı`);
  redirect("/");
}

export default function GirisPage({
  searchParams,
}: {
  searchParams: { hata?: string };
}) {
  return (
    <div className="mx-auto mt-10 max-w-md">
      <div className="kart">
        <h1 className="mb-2 text-2xl font-extrabold">🏢 Apartman Yönetimi</h1>
        <p className="mb-4 text-lg text-gray-600">
          Devam etmek için giriş yapın.
        </p>
        {searchParams.hata && (
          <div className="kritik-uyari mb-4">
            Kullanıcı adı veya şifre hatalı.
          </div>
        )}
        <form action={login} className="space-y-4">
          <div>
            <label className="etiket">Kullanıcı Adı</label>
            <input name="username" className="girdi" required autoFocus />
          </div>
          <div>
            <label className="etiket">Şifre</label>
            <input name="password" type="password" className="girdi" required />
          </div>
          <button className="buton-mavi w-full">Giriş Yap</button>
        </form>
        <p className="mt-4 text-base text-gray-500">
          Demo hesap: <b>yonetici</b> / <b>yonetici123</b>
        </p>
      </div>
    </div>
  );
}
