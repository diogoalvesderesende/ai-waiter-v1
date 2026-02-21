/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: { allowedOrigins: [], bodySizeLimit: "10mb" }
  }
};

export default nextConfig;
