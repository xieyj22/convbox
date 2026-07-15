import { describe, it, expect } from 'vitest'
import { parseOutTimeUs } from '../../src/core/progress-parser'

describe('parseOutTimeUs', () => {
  it('returns seconds from out_time_us line', () => {
    expect(parseOutTimeUs('out_time_us=1500000')).toBe(1.5)
    expect(parseOutTimeUs('out_time_us=0')).toBe(0)
  })
  it('returns null for other lines', () => {
    expect(parseOutTimeUs('frame=42')).toBeNull()
    expect(parseOutTimeUs('progress=continue')).toBeNull()
  })
})
