export default {
  devIndicators: false,
  experimental: { cpus: 2 },
  poweredByHeader: false,
  async rewrites() {
    return [
      { source: "/", destination: "/site/index.html" },
      { source: "/client/:path*", destination: "/client-site/index.html" },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};
