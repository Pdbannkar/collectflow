/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    // Short AutoPay approval link: the button address in the cf_mandate_request WhatsApp template.
    return [{ source: '/m/:token', destination: '/api/payu/mandate/:token', permanent: false }];
  },
  async rewrites() {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'https://collectflow-api-xgur.onrender.com';
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiUrl}/api/v1/:path*`,
      },
      // Everything else under /api goes to the API's /api/v1. These rewrites run after the app's own
      // routes, so /api/verification/* (handled by Next.js) is never forwarded.
      {
        source: '/api/:path*',
        destination: `${apiUrl}/api/v1/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
