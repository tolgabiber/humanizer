// PWA manifesti: telefonda "Ana ekrana ekle" denildiğinde uygulama
// kendi ikonu ve adıyla, tarayıcı çubuğu olmadan tam ekran açılır.
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Apartman Yönetim Paneli",
    short_name: "Apartman",
    description: "Apartman aidat, gider, karar ve makbuz takibi",
    start_url: "/",
    display: "standalone",
    background_color: "#f3f4f6",
    theme_color: "#1e3a8a",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
