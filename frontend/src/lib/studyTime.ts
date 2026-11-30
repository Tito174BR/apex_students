// Textos do tempo de estudo (BR-STUDY-011). A regra e a contagem são do servidor.
import type { StudyTimeStatus } from '@/lib/api'

export function formatStudyDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60))
  const h = Math.floor(total / 60)
  const m = total % 60
  return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`
}

export function rechargeLabel(status: StudyTimeStatus, now = new Date()): string {
  if (!status.rechargeAt) return ''
  const at = new Date(status.rechargeAt)
  const sameDay = at.toDateString() === now.toDateString()
  const time = at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  return sameDay ? `às ${time}` : `${at.toLocaleDateString('pt-BR')} às ${time}`
}
