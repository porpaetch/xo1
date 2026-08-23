/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    WALLET_CONNECT_REOWN_API: process.env.WALLET_CONNECT_REOWN_API,
  },
};

module.exports = nextConfig;
