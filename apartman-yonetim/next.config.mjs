/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Sunucu tarafı Prisma paketinin dışarıda tutulması
    serverComponentsExternalPackages: ["@prisma/client"],
    // Dekont/fatura görseli yüklemeleri için form boyut sınırı
    serverActions: {
      bodySizeLimit: "8mb",
    },
  },
};

export default nextConfig;
