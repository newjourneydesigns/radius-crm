/** @type {import('next').NextConfig} */
const nextConfig = {
  // Remove static export for now since we have dynamic routes with database dependencies
  trailingSlash: true,
  // ESLint and TypeScript are enforced in CI (.github/workflows/ci.yml), which
  // gates every PR. The build still type-checks; skipping lint here keeps
  // Netlify build minutes down since CI already ran it.
  eslint: {
    ignoreDuringBuilds: true
  },
  images: {
    unoptimized: true
  },
  experimental: {
    // node-ical (ICS calendar parsing) doesn't survive webpack bundling —
    // load it from node_modules at runtime instead.
    serverComponentsExternalPackages: ['node-ical']
  },
  env: {
    // Exposed to the browser at build time
    NEXT_PUBLIC_APP_VERSION:
      process.env.NEXT_PUBLIC_APP_VERSION || process.env.npm_package_version || '0.0.0'
  },
  // The leader-facing app moved from /circle-summary to /circle-leader-toolkit.
  // These 308 redirects keep already-installed home-screen PWAs, magic-link
  // sign-in emails, push deep links, and old bookmarks working at the new path.
  // Icon assets were intentionally left at their original /circle-summary-icon-*
  // filenames, so they are not redirected.
  async redirects() {
    return [
      { source: '/circle-summary', destination: '/circle-leader-toolkit', permanent: true },
      { source: '/circle-summary/:path*', destination: '/circle-leader-toolkit/:path*', permanent: true },
      { source: '/api/circle-summary/:path*', destination: '/api/circle-leader-toolkit/:path*', permanent: true },
      { source: '/api/admin/circle-summary-inbox', destination: '/api/admin/circle-leader-toolkit-inbox', permanent: true },
      { source: '/api/admin/circle-summary-messages', destination: '/api/admin/circle-leader-toolkit-messages', permanent: true },
      { source: '/manifest-circle-summary.json', destination: '/manifest-circle-leader-toolkit.json', permanent: true }
    ];
  }
};

module.exports = nextConfig;
