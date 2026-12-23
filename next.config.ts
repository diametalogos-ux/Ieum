import type { NextConfig } from "next";

const FLOWER_HOST = 'flower.ieum-log.shop'

const nextConfig: NextConfig = {
  // 폰/외부 기기에서 dev 서버 접속 시 hydration 활성화
  allowedDevOrigins: [
    '192.168.29.24',
    '*.ngrok-free.dev',
    '*.ngrok-free.app',
    '*.ngrok.io',
  ],
  // 서비스 분리 이전에 배포/공유된 URL 하위호환 유지
  async redirects() {
    return [
      { source: '/invite/:slug', destination: '/wedding/invite/:slug', permanent: true },
    ]
  },
  // 호스트 기반 서브도메인 라우팅
  // flower.ieum-log.shop 의 /, /order/*, /redirect 를 /wreath 하위로 rewrite 하여
  // 브라우저 주소창에서 '/wreath' prefix 가 보이지 않도록 함.
  // /api/wreath/*, /_next/*, 정적 파일, 기존 /wreath/* 경로는 그대로 통과.
  async rewrites() {
    const flowerHas = [{ type: 'host' as const, value: FLOWER_HOST }]
    return {
      beforeFiles: [
        {
          source: '/',
          has: flowerHas,
          destination: '/wreath',
        },
        {
          source: '/order/:path*',
          has: flowerHas,
          destination: '/wreath/order/:path*',
        },
        {
          source: '/redirect',
          has: flowerHas,
          destination: '/wreath/redirect',
        },
      ],
      afterFiles: [],
      fallback: [],
    }
  },
};

export default nextConfig;
