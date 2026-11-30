import { describe, expect, it } from 'vitest'
import { adminOverageCrossed } from '../adminOverage'

describe('adminOverageCrossed', () => {
  it('avisa só ao atravessar uma faixa', () => {
    expect(adminOverageCrossed(90, 99)).toBeNull()
    expect(adminOverageCrossed(99, 101)).toBe(100)
    expect(adminOverageCrossed(101, 140)).toBeNull()
    expect(adminOverageCrossed(149, 210)).toBe(200)
  })
})
