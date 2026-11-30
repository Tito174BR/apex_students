// ADMIN sem limite de IA: faixa de alerta do uso acima da cota do Apex (100%, 150%, 200%...).
// Espelha `adminOverageCrossed` do backend (core/subscription/ai-usage-quota.ts).
const STEP = 50

export function adminOverageCrossed(percentBefore: number, percentAfter: number): number | null {
  if (percentAfter < 100) return null
  const band = (percent: number) => (percent < 100 ? -1 : Math.floor((percent - 100) / STEP))
  return band(percentAfter) > band(percentBefore) ? 100 + band(percentAfter) * STEP : null
}
