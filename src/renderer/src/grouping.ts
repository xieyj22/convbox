/**
 * 按 ext 分组统计「已勾选」的受支持文件数。
 *
 * 每种受支持扩展名都会出现在结果里（即使当前 0 个已勾选），
 * 这样「按类型批量」条的 ext 行不会因取消勾选而闪烁消失；
 * count 随勾选实时变化（取消勾选一个 png：14 → 13）。
 *
 * ext 集合与「遍历全部 supportedEntries」一致，只改变 count 的口径，
 * 因此 load() 里 `for (const g of groups.value)` 初始化 bulkSel 的行为不变。
 */
export function groupCheckedCounts<T extends { ext: string; path: string }>(
  entries: T[],
  checked: Set<string>
): { ext: string; count: number }[] {
  const m = new Map<string, number>()
  for (const e of entries) m.set(e.ext, (m.get(e.ext) ?? 0) + (checked.has(e.path) ? 1 : 0))
  return Array.from(m, ([ext, count]) => ({ ext, count }))
}
