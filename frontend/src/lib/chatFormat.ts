// Formatação das conversas (página de Mensagens e caixas do feed): agrupa
// por dia e junta mensagens seguidas da mesma pessoa. Só apresentação.
import type { DirectMessage } from '@/stores/messages'

export interface DayGroup {
  label: string
  items: (DirectMessage & { first: boolean })[]
}

export function dayLabel(date: Date, now: Date = new Date()): string {
  const yesterday = new Date(now.getTime() - 86_400_000)
  if (date.toDateString() === now.toDateString()) return 'Hoje'
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem'
  return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
}

export function messageTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function groupByDay(messages: DirectMessage[], now: Date = new Date()): DayGroup[] {
  const groups: DayGroup[] = []
  let lastDay = ''
  let lastFrom = ''
  for (const message of messages) {
    const date = new Date(message.sentAt)
    const day = date.toDateString()
    if (day !== lastDay) {
      groups.push({ label: dayLabel(date, now), items: [] })
      lastDay = day
      lastFrom = ''
    }
    groups[groups.length - 1]!.items.push({ ...message, first: message.from !== lastFrom })
    lastFrom = message.from
  }
  return groups
}
