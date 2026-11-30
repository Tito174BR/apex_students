/** "em 3 dias", "em 5 h", "em 20 min" ou "agora", a partir da próxima renovação dos corações. */
export function untilRenewal(renewsAt: string | null, now: Date = new Date()): string {
  if (!renewsAt) return ''
  const minutes = Math.ceil((new Date(renewsAt).getTime() - now.getTime()) / 60_000)
  if (minutes <= 0) return 'agora'
  if (minutes < 60) return `em ${minutes} min`
  const hours = Math.ceil(minutes / 60)
  if (hours < 24) return `em ${hours} h`
  const days = Math.ceil(hours / 24)
  return days === 1 ? 'em 1 dia' : `em ${days} dias`
}
