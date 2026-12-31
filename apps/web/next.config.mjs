const demo =
  process.env.NEXT_PUBLIC_CLIFF_DEMO_MODE ??
  (process.env.VERCEL === "1" ? "1" : "0");
const config = {
  env: { NEXT_PUBLIC_CLIFF_DEMO_MODE: demo },
  devIndicators: false,
  turbopack: { root: import.meta.dirname },
  async rewrites() {
    if (demo === "1") return [];
    return [
      { source: "/api/:path*", destination: "http://127.0.0.1:8000/:path*" },
    ];
  },
};

export default config;
