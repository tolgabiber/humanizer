// Veritabanında saklanan dosyaları (dekont/fatura) sunar.
// Middleware sayesinde yalnızca giriş yapmış kullanıcılar erişebilir.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const file = await db.storedFile.findUnique({
    where: { id: Number(params.id) },
  });
  if (!file) {
    return NextResponse.json({ hata: "Dosya bulunamadı" }, { status: 404 });
  }
  return new NextResponse(Buffer.from(file.data), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": `inline; filename="${encodeURIComponent(file.name)}"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
