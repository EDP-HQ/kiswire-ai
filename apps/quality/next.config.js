/** @type {import('next').NextConfig} */
module.exports = {
  transpilePackages: ["@factory_ai/ui", "@factory_ai/auth", "@factory_ai/types"],
  // Allow time for local model replies through the same-origin proxy.
  experimental: { proxyTimeout: 315_000 },
  rewrites: require("../../packages/config/hub-status-rewrite.cjs"),
};
