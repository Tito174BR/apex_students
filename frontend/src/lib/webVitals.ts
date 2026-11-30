// Web Vitals reais de quem usa o app (BR-ADMIN-008): LCP, INP e CLS vão para a API quando a página
// fica oculta, sem nenhum dado da pessoa. Carregado depois que a página abriu, fora da entrada.
import { onCLS, onINP, onLCP, type Metric } from 'web-vitals'

const ENDPOINT = '/api/v1/metrics/web-vitals'

export function reportWebVitals(send: (body: string) => boolean = beacon): void {
  const pending = new Map<string, number>()
  const flush = () => {
    if (!pending.size) return
    const body = JSON.stringify([...pending].map(([name, value]) => ({ name, value })))
    pending.clear()
    send(body)
  }
  const keep = (metric: Metric) => pending.set(metric.name, metric.value)
  onLCP(keep)
  onINP(keep)
  onCLS(keep)
  // A biblioteca entrega o valor final quando a aba fica oculta; um envio só por página.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
}

function beacon(body: string): boolean {
  return navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: 'application/json' })) ?? false
}
