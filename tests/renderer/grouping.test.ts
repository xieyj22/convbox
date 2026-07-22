import { describe, it, expect } from 'vitest'
import { groupCheckedCounts } from '../../src/renderer/src/grouping'

describe('groupCheckedCounts', () => {
  it('count 只数已勾选的文件，不勾选的不计入', () => {
    const entries = [
      { ext: 'png', path: 'a.png' },
      { ext: 'png', path: 'b.png' },
      { ext: 'jpg', path: 'c.jpg' }
    ]
    const checked = new Set(['a.png', 'b.png', 'c.jpg'])
    expect(groupCheckedCounts(entries, checked)).toEqual([
      { ext: 'png', count: 2 },
      { ext: 'jpg', count: 1 }
    ])
  })

  it('取消勾选一个 png，该类型 count 实时下降（14 → 13）', () => {
    const entries = Array.from({ length: 14 }, (_, i) => ({ ext: 'png', path: `p${i}.png` }))
    const all = new Set(entries.map((e) => e.path))
    expect(groupCheckedCounts(entries, all)[0].count).toBe(14)
    all.delete('p0.png') // 取消勾选一个
    expect(groupCheckedCounts(entries, all)[0].count).toBe(13)
  })

  it('某种类型全部未勾选时仍保留该 ext 行，count 为 0（行不闪烁消失）', () => {
    const entries = [
      { ext: 'png', path: 'a.png' },
      { ext: 'png', path: 'b.png' },
      { ext: 'webm', path: 'c.webm' }
    ]
    const checked = new Set(['a.png', 'b.png']) // webm 一个没勾
    const got = groupCheckedCounts(entries, checked)
    expect(got).toContainEqual({ ext: 'webm', count: 0 })
    expect(got.find((g) => g.ext === 'png')?.count).toBe(2)
  })

  it('空集或空勾选返回空 / 全 0', () => {
    expect(groupCheckedCounts([], new Set())).toEqual([])
    const got = groupCheckedCounts([{ ext: 'png', path: 'a.png' }], new Set())
    expect(got).toEqual([{ ext: 'png', count: 0 }])
  })
})
