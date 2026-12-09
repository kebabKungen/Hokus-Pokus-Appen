import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@hpq/ai', '@hpq/brand', '@hpq/core', '@hpq/database', '@hpq/gamification', '@hpq/question-engine', '@hpq/scoring', '@hpq/server', '@hpq/types', '@hpq/ui'],
  // Mobilappen anropar API:t från en annan origin.
  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET,POST,PATCH,DELETE,OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Authorization, Content-Type' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default config;
