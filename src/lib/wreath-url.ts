import { headers } from 'next/headers'

export const FLOWER_HOST = 'flower.ieum-log.shop'

/**
 * 서버 컴포넌트에서 사용. flower 서브도메인이면 '' (prefix 생략),
 * 메인 도메인이면 '/wreath'. Link href를 `${base}/order/${key}` 식으로 작성.
 */
export async function getWreathBase(): Promise<'' | '/wreath'> {
  const h = await headers()
  const raw = h.get('x-forwarded-host') ?? h.get('host') ?? ''
  const host = raw.split(':')[0].toLowerCase()
  return host === FLOWER_HOST ? '' : '/wreath'
}
