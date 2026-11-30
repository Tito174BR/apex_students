import { describe, expect, it } from 'vitest'
import { dayLabel, groupByDay } from '../chatFormat'

const now = new Date('2026-10-12T15:00:00')
const msg = (id: string, from: string, sentAt: string) => ({ id, from, body: id, sentAt })

describe('chatFormat', () => {
  it('rótulos de dia', () => {
    expect(dayLabel(new Date('2026-10-12T08:00:00'), now)).toBe('Hoje')
    expect(dayLabel(new Date('2026-10-11T23:00:00'), now)).toBe('Ontem')
    expect(dayLabel(new Date('2026-10-02T10:00:00'), now)).toMatch(/2/)
  })

  it('agrupa por dia e marca a primeira de cada sequência', () => {
    const groups = groupByDay(
      [
        msg('a', 'me', '2026-10-11T10:00:00'),
        msg('b', 'x', '2026-10-12T09:00:00'),
        msg('c', 'x', '2026-10-12T09:01:00'),
        msg('d', 'me', '2026-10-12T09:02:00'),
      ],
      now,
    )
    expect(groups.map((g) => g.label)).toEqual(['Ontem', 'Hoje'])
    expect(groups[1]!.items.map((m) => m.first)).toEqual([true, false, true])
  })
})
