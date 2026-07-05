import type { Config } from "tailwindcss";

/**
 * Tasarım şartları:
 * - Yaşlıların okuyabileceği büyük yazı (temel punto 17px ~ 15pt üzeri)
 * - Durum renkleri: borç kırmızı, ödendi yeşil, beklemede turuncu,
 *   bilgi mavi, hukuki uyarı sarı zemin, kritik hata kırmızı zemin
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontSize: {
        base: ["17px", "1.6"],
        lg: ["19px", "1.6"],
        xl: ["22px", "1.5"],
        "2xl": ["26px", "1.4"],
        "3xl": ["32px", "1.3"],
      },
      colors: {
        borc: "#dc2626", // kırmızı
        odendi: "#16a34a", // yeşil
        beklemede: "#ea580c", // turuncu
        bilgi: "#2563eb", // mavi
        hukuki: "#fef9c3", // sarı zemin
        kritik: "#fee2e2", // kırmızı zemin
      },
    },
  },
  plugins: [],
};
export default config;
