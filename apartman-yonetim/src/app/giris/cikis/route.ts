// Çıkış işlemi: oturum çerezini siler.
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";

export async function POST(req: Request) {
  cookies().delete(SESSION_COOKIE);
  return NextResponse.redirect(new URL("/giris", req.url));
}
