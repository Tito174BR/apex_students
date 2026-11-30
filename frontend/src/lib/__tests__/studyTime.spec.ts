import { describe, expect, it } from 'vitest'
import { formatStudyDuration, rechargeLabel } from '../studyTime'

describe('studyTime', () => {
  it('formata a duração', () => {
    expect(formatStudyDuration(5400)).toBe('1h30')
    expect(formatStudyDuration(14400)).toBe('4h')
    expect(formatStudyDuration(600)).toBe('10 min')
  })
  it('recarga no mesmo dia mostra só a hora', () => {
    const now = new Date('2026-11-12T12:00:00')
    const label = rechargeLabel(
      {
        limitSeconds: 5400,
        usedSeconds: 5400,
        remainingSeconds: 0,
        blocked: true,
        rechargeAt: new Date('2026-11-12T15:00:00').toISOString(),
      },
      now,
    )
    expect(label).toBe('às 15:00')
  })
})
