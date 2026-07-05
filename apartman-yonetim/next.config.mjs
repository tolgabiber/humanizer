/** @type {import('next').NextConfig} */
const nextConfig = {
  // Sunucu tarafı Prisma paketinin dışarıda tutulması
  experimental: {
    serverComponentsExternalPackages: ["@prisma/client"],
  },
};

export default nextConfig;
