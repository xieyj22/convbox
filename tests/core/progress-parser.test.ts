import { describe, it, expect } from 'vitest'
import { parseOutTimeUs, parseDurationFromStderr } from '../../src/core/progress-parser'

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

describe('parseDurationFromStderr', () => {
  it('returns seconds from a Duration header line', () => {
    expect(parseDurationFromStderr('  Duration: 00:00:10.04, start: 0.000000, bitrate: 1234 kb/s')).toBeCloseTo(10.04)
  })
  it('parses HH:MM:SS into total seconds', () => {
    expect(parseDurationFromStderr('  Duration: 01:02:03.50, bitrate: 500 kb/s')).toBeCloseTo(1 * 3600 + 2 * 60 + 3.5)
  })
  it('returns null when duration is N/A', () => {
    expect(parseDurationFromStderr('  Duration: N/A, start: 0.000000')).toBeNull()
  })
  it('returns null for unrelated stderr lines', () => {
    expect(parseDurationFromStderr('Press [q] to quit')).toBeNull()
    expect(parseDurationFromStderr('frame=42 fps=0.0 q=0.0')).toBeNull()
  })
})
