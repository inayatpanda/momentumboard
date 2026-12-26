// Task 7 (PWA rebuild): the token system + self-hosted fonts. File-level
// assertions on purpose — the render-blocking third-party font origin
// (recon §2.6 row 0a) and the two-theme token contract are build facts, and a
// jsdom render can't see either.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')

describe('token system + fonts', () => {
  it('index.html carries no third-party font origin and preloads the self-hosted face', () => {
    const html = read('index.html')
    expect(html).not.toContain('fonts.googleapis.com')
    expect(html).not.toContain('fonts.gstatic.com')
    expect(html).toContain('rel="preload"')
    expect(html).toContain('/fonts/archivo-var.woff2')
  })

  it('tokens.css defines the Marine Drive palette once for each theme, dark by night and cream by day', () => {
    const css = read('src/styles/tokens.css')
    expect(css).toContain(":root[data-theme='dark']")
    expect(css).toContain(":root[data-theme='light']")
    // one definition per theme block
    expect(css.match(/--accent:/g)?.length).toBe(2)
    expect(css).toContain('--accent: #ffd98c') // the lamps
    expect(css).toContain('--accent: #0a6478') // the bay
    expect(css.toLowerCase()).not.toMatch(/--(bg|surface-1): #fff(fff)?;/) // light is cream, never white
    for (const token of ['--bg', '--surface-1', '--surface-2', '--border', '--text', '--text-dim', '--long', '--short', '--warn', '--radius-card']) {
      expect(css.match(new RegExp(`${token}:`, 'g'))?.length, token).toBeGreaterThanOrEqual(2)
    }
  })

  it('every word stays readable: 4.5 to 1 or better on every surface, in both themes', () => {
    const css = read('src/styles/tokens.css')
    const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
    for (const theme of ['dark', 'light']) {
      const block = css.split(`:root[data-theme='${theme}'] {`)[1].split('}')[0]
      const token = (name: string) => new RegExp(`${name}: (#[0-9a-f]{6})`).exec(block)![1]
      for (const ink of ['--text', '--text-dim', '--accent', '--long', '--short', '--warn', '--water'])
        for (const ground of ['--bg', '--surface-1', '--surface-2'])
          expect(ratio(token(ink), token(ground)), `${theme} ${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5)
      expect(ratio(token('--on-accent'), token('--accent')), `${theme} button`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('tokens.css loads AFTER site.css so the v2 palette wins the --bg/--text collision', () => {
    const main = read('src/main.tsx')
    const siteAt = main.indexOf("import './styles/site.css'")
    const tokensAt = main.indexOf("import './styles/tokens.css'")
    expect(siteAt).toBeGreaterThan(-1)
    expect(tokensAt).toBeGreaterThan(-1)
    expect(tokensAt).toBeGreaterThan(siteAt) // last import wins equal-specificity :root vars
  })

  it('self-hosted font files exist and @font-face points at them', () => {
    const css = read('src/styles/tokens.css')
    expect(css).toContain('@font-face')
    expect(css).toContain("url('/fonts/")
    expect(() => read('public/fonts/archivo-var.woff2')).not.toThrow()
    expect(() => read('public/fonts/inter-var.woff2')).not.toThrow()
    expect(() => read('public/fonts/fraunces-var.woff2')).not.toThrow()
  })
})
