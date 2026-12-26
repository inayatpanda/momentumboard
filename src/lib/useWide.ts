import { useEffect, useState } from 'react'
const wideNow = (px: number) => typeof window !== 'undefined' && window.innerWidth >= px
export function useWide(px: number): boolean {
  const [wide, setWide] = useState(() => wideNow(px))
  useEffect(() => { const read = () => setWide(wideNow(px)); read(); window.addEventListener('resize', read); return () => window.removeEventListener('resize', read) }, [px])
  return wide
}
