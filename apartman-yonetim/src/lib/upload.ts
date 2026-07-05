// Basit dosya yükleme: public/uploads altına kaydeder, göreli yolu döndürür.
import { writeFile, mkdir } from "fs/promises";
import path from "path";

export async function saveUpload(file: File | null): Promise<string | null> {
  if (!file || file.size === 0) return null;
  const dir = path.join(process.cwd(), "public", "uploads");
  await mkdir(dir, { recursive: true });
  const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_")}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(dir, safeName), buffer);
  return `/uploads/${safeName}`;
}
