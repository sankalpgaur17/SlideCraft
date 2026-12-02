import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The engine packages are TypeScript workspace packages shared with Node; bundle them for the browser.
  transpilePackages: ['@slidecraft/pptx-core', '@slidecraft/tools'],
};

export default nextConfig;
