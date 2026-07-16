import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listEntries, classifyPaths } from '../../src/main/list-entries'

function setup(): string {
  const root = mkdtempSync(join(tmpdir(), 'convbox-list-'))
  writeFileSync(join(root, 'a.PNG'), Buffer.from([1, 2, 3]))
  writeFileSync(join(root, 'b.txt'), 'hi')
  mkdirSync(join(root, 'sub'))
  writeFileSync(join(root, 'sub', 'c.jpg'), 'x')
  return root
}

describe('listEntries', () => {
  it('flat: 顶层文件，派生小写 ext，含 size', () => {
    const entries = listEntries(setup(), false).sort((a, b) => a.name.localeCompare(b.name))
    expect(entries.map((e) => e.name)).toEqual(['a.PNG', 'b.txt'])
    expect(entries[0].ext).toBe('png')
    expect(entries[0].size).toBe(3)
    expect(entries.every((e) => e.path.includes('sub') === false)).toBe(true)
  })

  it('recursive: 含子目录文件', () => {
    const names = listEntries(setup(), true).map((e) => e.name).sort()
    expect(names).toEqual(['a.PNG', 'b.txt', 'c.jpg'])
  })
})

describe('classifyPaths', () => {
  it('拆分文件与文件夹', () => {
    const root = setup()
    const r = classifyPaths([join(root, 'a.PNG'), join(root, 'sub'), join(root, 'b.txt')])
    expect(r.files.sort()).toEqual([join(root, 'a.PNG'), join(root, 'b.txt')])
    expect(r.folders).toEqual([join(root, 'sub')])
  })
})
