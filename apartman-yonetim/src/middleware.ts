// Oturum kontrolü: giriş yapmamış kullanıcıları /giris sayfasına yönlendirir.
import { NextRequest, NextResponse } from "next/server";

const PUBLIC_PATHS = [
  "/giris",
  "/_next",
  "/favicon.ico",
  "/icon.svg",
  "/manifest.webmanifest",
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }
  const token = req.cookies.get("apartman_oturum")?.value;
  if (!token) {
    const url = req.nextUrl.clone();
    url.pathname = "/giris";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/public).*)"],
};
