// Excel (CSV) dışa aktarım — UTF-8 BOM ile Türkçe karakter desteği
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getUnitBalances } from "@/lib/balance";
import { GIDER_KATEGORILERI, ODEME_YONTEMLERI, ayAdi } from "@/lib/format";

function csv(rows: (string | number)[][]): string {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = String(c ?? "");
          return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(";")
    )
    .join("\n");
}

function response(filename: string, rows: (string | number)[][]) {
  const body = "﻿" + csv(rows); // BOM: Excel Türkçe karakterleri doğru açar
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
    },
  });
}

export async function GET(req: NextRequest) {
  const tur = req.nextUrl.searchParams.get("tur");
  const d = (x: Date) => new Date(x).toLocaleDateString("tr-TR");

  switch (tur) {
    case "kasa-defteri": {
      const [payments, expenses] = await Promise.all([
        db.payment.findMany({ include: { unit: { include: { residents: true } } } }),
        db.expense.findMany(),
      ]);
      const rows: (string | number)[][] = [
        ["Tarih", "Tür", "Açıklama", "Gelir (TL)", "Gider (TL)"],
      ];
      const all = [
        ...payments.map((p) => ({
          date: p.date,
          tur: "Tahsilat",
          desc: `${p.unit.type === "DUKKAN" ? "Dükkan" : "Daire " + p.unit.no} - ${p.unit.residents[0]?.name ?? ""}`,
          gelir: p.amount,
          gider: 0,
        })),
        ...expenses.map((e) => ({
          date: e.date,
          tur: "Gider",
          desc: e.title,
          gelir: 0,
          gider: e.amount,
        })),
      ].sort((a, b) => +new Date(a.date) - +new Date(b.date));
      for (const r of all) rows.push([d(r.date), r.tur, r.desc, r.gelir, r.gider]);
      return response("kasa-defteri", rows);
    }
    case "borclular": {
      const balances = await getUnitBalances();
      const rows: (string | number)[][] = [
        ["Bölüm", "Malik/Kiracı", "Tahakkuk (TL)", "Ödenen (TL)", "Borç (TL)"],
      ];
      for (const b of balances.filter((x) => x.balance > 0)) {
        rows.push([
          b.type === "DUKKAN" ? "Dükkan" : `Daire ${b.no}`,
          b.residentName,
          b.charged,
          b.paid,
          b.balance,
        ]);
      }
      return response("borclu-listesi", rows);
    }
    case "odemeler": {
      const payments = await db.payment.findMany({
        include: { unit: { include: { residents: true } }, due: true, receipt: true },
        orderBy: { date: "asc" },
      });
      const rows: (string | number)[][] = [
        ["Tarih", "Bölüm", "Kişi", "Dönem", "Yöntem", "Makbuz No", "Tutar (TL)"],
      ];
      for (const p of payments) {
        rows.push([
          d(p.date),
          p.unit.type === "DUKKAN" ? "Dükkan" : `Daire ${p.unit.no}`,
          p.unit.residents[0]?.name ?? "",
          p.due ? (p.due.type === "TEK_SEFERLIK" ? `${p.due.year} Tek Seferlik` : `${ayAdi(p.due.month)} ${p.due.year}`) : "",
          ODEME_YONTEMLERI[p.method] ?? p.method,
          p.receipt?.number ?? "",
          p.amount,
        ]);
      }
      return response("odeme-gecmisi", rows);
    }
    case "giderler": {
      const expenses = await db.expense.findMany({ orderBy: { date: "asc" } });
      const rows: (string | number)[][] = [
        ["Tarih", "Başlık", "Kategori", "Ödeyen", "Belge", "Tutar (TL)"],
      ];
      for (const e of expenses) {
        rows.push([
          d(e.date),
          e.title,
          GIDER_KATEGORILERI[e.category] ?? e.category,
          e.paidBy ?? "",
          e.documentPath ? "Var" : "Yok",
          e.amount,
        ]);
      }
      return response("gider-listesi", rows);
    }
    case "kararlar": {
      const decisions = await db.decision.findMany({
        include: { votes: true },
        orderBy: { date: "asc" },
      });
      const rows: (string | number)[][] = [
        ["Tarih", "Başlık", "Tür", "Kabul", "Ret", "Çekimser", "Duyuruldu", "Noter"],
      ];
      for (const dc of decisions) {
        rows.push([
          d(dc.date),
          dc.title,
          dc.meetingType === "OLAGAN" ? "Olağan" : "Olağanüstü",
          dc.votes.filter((v) => v.vote === "KABUL").length,
          dc.votes.filter((v) => v.vote === "RET").length,
          dc.votes.filter((v) => v.vote === "CEKIMSER").length,
          dc.whatsappSent ? "Evet" : "Hayır",
          dc.notaryRequired ? "Gerekebilir" : "-",
        ]);
      }
      return response("karar-defteri", rows);
    }
    case "whatsapp": {
      const messages = await db.whatsappMessage.findMany({ orderBy: { createdAt: "asc" } });
      const rows: (string | number)[][] = [["Tarih", "Tür", "Alıcı", "Mesaj"]];
      for (const m of messages) {
        rows.push([new Date(m.createdAt).toLocaleString("tr-TR"), m.type, m.recipient, m.body]);
      }
      return response("whatsapp-kayitlari", rows);
    }
    case "banka": {
      const txs = await db.bankTransaction.findMany({
        include: { matchedUnit: { include: { residents: true } } },
        orderBy: { date: "asc" },
      });
      const rows: (string | number)[][] = [
        ["Tarih", "Tutar (TL)", "Açıklama", "Eşleşen Bölüm", "Kişi", "Durum", "Dekont"],
      ];
      for (const t of txs) {
        rows.push([
          d(t.date),
          t.amount,
          t.description ?? "",
          t.matchedUnit ? (t.matchedUnit.type === "DUKKAN" ? "Dükkan" : `Daire ${t.matchedUnit.no}`) : "",
          t.matchedUnit?.residents[0]?.name ?? "",
          t.status,
          t.dekontPath ? "Var" : "Yok",
        ]);
      }
      return response("banka-eslesme", rows);
    }
    default:
      return NextResponse.json({ hata: "Geçersiz rapor türü" }, { status: 400 });
  }
}
