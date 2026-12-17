const upstream = process.env.RAILWAY_API_ORIGIN;
if (upstream) {
  const url = new URL(upstream);
  if (
    url.origin !== upstream ||
    (url.protocol !== "https:" &&
      !(url.hostname === "localhost" && !process.env.VERCEL))
  ) {
    throw new Error(
      "Set RAILWAY_API_ORIGIN to the Railway HTTPS origin without a path or trailing slash.",
    );
  }
}

export default {
  ...(process.env.NGINX_PROXY === "1" ? { output: "standalone" } : {}),
  env: {
    NEXT_PUBLIC_PROXY_API: upstream || process.env.NGINX_PROXY === "1" ? "1" : "0",
  },
  devIndicators: false,
  experimental: { cpus: 2 },
  poweredByHeader: false,
  async rewrites() {
    return [
      ...(upstream
        ? [
            { source: "/api/:path*", destination: upstream + "/api/:path*" },
            { source: "/health", destination: upstream + "/health" },
            { source: "/socket.io", destination: upstream + "/socket.io/" },
          ]
        : []),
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
