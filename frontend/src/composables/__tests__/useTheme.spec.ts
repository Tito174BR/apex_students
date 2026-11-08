import { beforeEach, describe, expect, it } from 'vitest'
import { THEME_COLORS, useTheme } from '../useTheme'

describe('useTheme', () => {
  beforeEach(() => {
    document.head.innerHTML = '<meta name="theme-color" content="#000000" />'
  })

  it('sincroniza a theme-color do app instalado com o tema escolhido', () => {
    const { applyTheme } = useTheme()
    const meta = document.querySelector('meta[name="theme-color"]')

    applyTheme('light')
    expect(meta?.getAttribute('content')).toBe(THEME_COLORS.light)

    applyTheme('dark')
    expect(meta?.getAttribute('content')).toBe(THEME_COLORS.dark)
  })
})
