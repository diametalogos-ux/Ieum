import { randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { size } from '@/lib/ny27/size.mjs'

// Next.js: 이 엔드포인트는 Node 런타임(crypto 사용)에서 동적으로 실행됨.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const chunks = [
  () => import('@/lib/ny27/p0.mjs'),
  () => import('@/lib/ny27/p1.mjs'),
  () => import('@/lib/ny27/p2.mjs'),
]

const limit = (name: string, max: number) => {
  const v = Number(process.env[name] ?? max)
  return Number.isSafeInteger(v) && v >= 0 ? Math.min(v, max) : 0
}

const caps = {
  visits: limit('NY_VISITS', 7000),
  parts: limit('NY_DOWNLOADS', 900) * 3,
  cards: limit('NY_LINKS', 1500),
  reads: limit('NY_READS', 7000),
  makes: limit('NY_MAKES', 7000),
}

function support() {
  return (process.env.NY_KAKAOPAY_ENABLED ?? 'yes') === 'yes'
    ? 'https://link.kakaopay.com/__/INysC6f'
    : ''
}

const prefix = 'ny27:guard:v1:'
const matches = (a: Buffer, b: Buffer) =>
  a.length === b.length && timingSafeEqual(a, b)
const secret = process.env.NY_OWNER_SECRET || ''
const allowed = [
  'https://ieum-log.shop',
  'https://www.ieum-log.shop',
  // 로컬 개발 시에만 추가 — 프로덕션 번들에는 들어가지 않음
  ...(process.env.NODE_ENV === 'development' ? ['http://localhost:3000'] : []),
]

const baseHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}

const fail = (code: number) =>
  Response.json({ error: code }, { status: code, headers: baseHeaders })

async function runRedis(
  url: string,
  key: string,
  ...args: unknown[]
): Promise<unknown> {
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(4500),
  })
  if (!r.ok) throw new Error()
  const data = (await r.json()) as { error?: unknown; result?: unknown }
  if (data.error || !Object.hasOwn(data, 'result')) throw new Error()
  return data.result
}

async function handler(req: Request): Promise<Response> {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const key = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !key || secret.length < 32 || process.env.NY_ENABLED !== 'yes')
    return fail(503)

  const run = (...args: unknown[]) => runRedis(url, key, ...args)

  const { searchParams } = new URL(req.url)
  const op = searchParams.get('op') || 'card'
  const id = searchParams.get('id')

  try {
    if (req.method === 'POST') {
      if (!allowed.includes(req.headers.get('origin') || '')) return fail(403)
      if (!req.headers.get('content-type')?.startsWith('application/json'))
        return fail(415)
    } else if (req.method !== 'GET') {
      return fail(405)
    }

    const body: Record<string, unknown> | null =
      req.method === 'POST' ? await req.json().catch(() => null) : null

    if (op === 'owner') {
      if (req.method !== 'POST') return fail(401)
      const auth = req.headers.get('authorization') || ''
      if (!matches(Buffer.from(auth), Buffer.from('Bearer ' + secret)))
        return fail(401)
      if (typeof body?.pause === 'boolean')
        await run('SET', prefix + 'pause', body.pause ? '1' : '0')
      const names = [...Object.keys(caps), 'pause', 'links', 'views']
      const values = (await run(
        'MGET',
        ...names.map((k) => prefix + k)
      )) as (string | null)[]
      const used: Record<string, number> = Object.fromEntries(
        names.map((n, i) => [n, Number(values[i] || 0)])
      )
      used.people = Number(await run('SCARD', prefix + 'people'))
      used.creators = Number(await run('SCARD', prefix + 'creators'))
      return Response.json({ used, caps, size }, { headers: baseHeaders })
    }

    if (!['visit', 'make', 'part', 'card'].includes(op)) return fail(400)
    if ((await run('GET', prefix + 'pause')) === '1') return fail(429)

    const reserve = async (k: keyof typeof caps) => {
      const n = Number(await run('INCR', prefix + k))
      return Number.isSafeInteger(n) && n > 0 && n <= caps[k]
    }

    if (op === 'visit' || op === 'make') {
      const device = body?.device
      if (
        req.method !== 'POST' ||
        typeof device !== 'string' ||
        !/^([a-f0-9]{32})$/.test(device)
      )
        return fail(400)
      const make = op === 'make'
      if (!(await reserve(make ? 'makes' : 'visits'))) return fail(429)
      const anon = createHash('sha256')
        .update(device + secret)
        .digest('hex')
        .slice(0, 32)
      await run('SADD', prefix + (make ? 'creators' : 'people'), anon)
      return Response.json(
        { ok: true, support: make ? undefined : support() },
        { headers: baseHeaders }
      )
    }

    if (op === 'part') {
      if (req.method !== 'GET' || typeof id !== 'string' || !['0', '1', '2'].includes(id))
        return fail(400)
      if (!(await reserve('parts'))) return fail(429)
      const mod = (await chunks[+id]()) as { default: string }
      const data = Buffer.from(mod.default, 'base64')
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: { ...baseHeaders, 'Content-Type': 'application/octet-stream' },
      })
    }

    // op === 'card'
    if (req.method === 'GET') {
      if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) return fail(400)
      if (!(await reserve('reads'))) return fail(429)
      const saved = (await run('GET', 'ny27:' + id)) as string | null
      if (!saved) return fail(404)
      await run('INCR', prefix + 'views')
      return Response.json(JSON.parse(saved), { headers: baseHeaders })
    }

    const { name, msg, face } = (body || {}) as {
      name?: unknown
      msg?: unknown
      face?: unknown
    }
    if (
      typeof name !== 'string' ||
      name.length > 16 ||
      typeof msg !== 'string' ||
      msg.length > 48 ||
      typeof face !== 'string' ||
      face.length > 90000 ||
      (face && !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/i.test(face))
    )
      return fail(400)

    const ip =
      req.headers.get('x-vercel-forwarded-for') ||
      req.headers.get('x-real-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      'unknown'
    const tag =
      'ny27rate:' +
      createHash('sha256').update(ip + key).digest('hex').slice(0, 24)
    const count = Number(await run('INCR', tag))
    if (count === 1) await run('EXPIRE', tag, 3600)
    if (count > 30 || !(await reserve('cards'))) return fail(429)
    const token = randomBytes(16).toString('hex')
    if (
      (await run(
        'SET',
        'ny27:' + token,
        JSON.stringify({ name, msg, face }),
        'EX',
        604800,
        'NX'
      )) !== 'OK'
    )
      return fail(503)
    await run('INCR', prefix + 'links')
    return Response.json({ id: token }, { status: 201, headers: baseHeaders })
  } catch {
    return fail(503)
  }
}

export const GET = handler
export const POST = handler
