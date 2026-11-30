import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeDraggable } from '../vlibrasDock'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
    key: (i) => Array.from(data.keys())[i] ?? null,
    get length() {
      return data.size
    },
  }
}

const pointer = (type: string, x: number, y: number) =>
  new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 })

function setup() {
  const access = document.createElement('div')
  const button = document.createElement('button')
  access.appendChild(button)
  document.body.appendChild(access)
  access.getBoundingClientRect = () =>
    ({ left: 940, top: 380, width: 40, height: 40, right: 980, bottom: 420 }) as DOMRect
  const opened = vi.fn<() => void>()
  button.addEventListener('click', opened)
  const stop = makeDraggable(access, button)
  return { access, button, opened, stop }
}

describe('makeDraggable (VLibras móvel)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
    Object.assign(window, { innerWidth: 1000, innerHeight: 800 })
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('um toque sem arrastar continua abrindo o VLibras', () => {
    const { access, button, opened, stop } = setup()
    access.dispatchEvent(pointer('pointerdown', 960, 400))
    window.dispatchEvent(pointer('pointerup', 961, 401))
    button.click()
    expect(opened).toHaveBeenCalledTimes(1)
    stop()
  })

  it('arrastar não abre o VLibras ao soltar, encaixa na borda mais próxima e lembra o lugar', () => {
    const { access, button, opened, stop } = setup()
    access.dispatchEvent(pointer('pointerdown', 960, 400))
    window.dispatchEvent(pointer('pointermove', 300, 200))
    expect(access.style.left).toBe('280px') // acompanha o ponteiro
    window.dispatchEvent(pointer('pointerup', 120, 200))
    // O clique que o navegador dispara depois do arraste é engolido.
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(opened).not.toHaveBeenCalled()
    expect(access.style.left).toBe('10px')
    expect(access.style.right).toBe('auto')
    expect(access.style.flexDirection).toBe('row-reverse')
    expect(button.style.left).toBe('0px')
    expect(access.style.width).toBe('')
    expect(JSON.parse(localStorage.getItem('apex-vlibras-dock')!)).toMatchObject({ side: 'left' })
    // Depois de arrastar, um toque normal volta a abrir.
    button.click()
    expect(opened).toHaveBeenCalledTimes(1)
    stop()
  })

  it('volta ao lugar guardado na visita seguinte', () => {
    localStorage.setItem('apex-vlibras-dock', JSON.stringify({ side: 'left', top: 0 }))
    const { access, stop } = setup()
    expect(access.style.left).toBe('10px')
    expect(access.style.top).toBe('10px')
    stop()
  })
})
