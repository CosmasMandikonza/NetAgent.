/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Enable standalone output for Docker (smaller production image)
  output: 'standalone',
  // Allow connecting to registry API on different port during dev
  async rewrites() {
    return [
      {
        source: '/api/proxy/:path*',
        destination: `${process.env.NEXT_PUBLIC_REGISTRY_URL || 'http://localhost:3003'}/:path*`,
      },
    ];
  },
  // Transpile ethers for SSR compatibility
  transpilePackages: ['ethers'],
};

module.exports = nextConfig;
