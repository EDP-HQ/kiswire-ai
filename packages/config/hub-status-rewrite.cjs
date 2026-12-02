module.exports = async function hubStatusRewrite() {
  const base = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:9000";
  return [...["/hub-status", "/hub-status/events", "/hub-chat"].map(path => ({
    source: "/api" + path,
    destination: new URL(path, base).href,
  })), { source: "/api/hub-logout", destination: new URL("/auth/logout", base).href }];
};
