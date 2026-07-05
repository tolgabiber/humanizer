// Dosya yükleme: dekont/fatura görselleri veritabanında saklanır.
// (Vercel gibi bulut sunucularda kalıcı disk olmadığı için diske yazılmaz.)
// Dosyalar /dosya/[id] adresinden, yalnızca giriş yapmış kullanıcılara sunulur.
import { db } from "./db";

const MAX_BOYUT = 5 * 1024 * 1024; // 5 MB

export async function saveUpload(file: File | null): Promise<string | null> {
  if (!file || file.size === 0) return null;
  if (file.size > MAX_BOYUT) {
    throw new Error("Dosya çok büyük (en fazla 5 MB). Lütfen daha küçük bir görsel yükleyin.");
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const stored = await db.storedFile.create({
    data: {
      name: file.name,
      mime: file.type || "application/octet-stream",
      data: buffer,
    },
  });
  return `/dosya/${stored.id}`;
}
