'use client'

import { useEffect, useState } from 'react'

type View = 'FLOWER' | 'WEDDING' | 'MAIN'

function detect(host: string, path: string): View {
  const h = host.toLowerCase()
  if (h.startsWith('flower.') || path.startsWith('/wreath')) return 'FLOWER'
  if (path.startsWith('/wedding')) return 'WEDDING'
  return 'MAIN'
}

const STYLE: Record<View, { label: string; bg: string; dot: string }> = {
  FLOWER: { label: 'FLOWER', bg: 'bg-amber-500', dot: 'bg-amber-200' },
  WEDDING: { label: 'WEDDING', bg: 'bg-rose-500', dot: 'bg-rose-200' },
  MAIN: { label: 'MAIN', bg: 'bg-slate-700', dot: 'bg-slate-300' },
}

export default function DevHostBadge() {
  const [info, setInfo] = useState<{ view: View; host: string; path: string } | null>(null)

  useEffect(() => {
    const update = () =>
      setInfo({
        view: detect(window.location.hostname, window.location.pathname),
        host: window.location.host,
        path: window.location.pathname,
      })
    update()
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])

  if (process.env.NODE_ENV !== 'development') return null
  if (!info) return null

  const s = STYLE[info.view]
  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed right-3 bottom-3 z-[9999] flex items-center gap-2 rounded-full px-3 py-1.5 font-mono text-[11px] font-semibold text-white shadow-lg shadow-black/20 ${s.bg}`}
      style={{ letterSpacing: '0.05em' }}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      <span>DEV · {s.label}</span>
      <span className="opacity-70">{info.host}{info.path}</span>
    </div>
  )
}
