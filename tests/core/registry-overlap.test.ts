import { describe, it, expect, vi } from 'vitest'
import { join } from 'node:path'
import { createRegistry } from '../../src/core/index'

const ROOT = join(__dirname, '..', '..')
// stub printToPdf 让 HtmlPdfConverter + ChainedConverter 也注册,覆盖全部分支
const stubPrint = async () => Buffer.alloc(0)

describe('registry 零重叠不变量', () => {
  it('默认 registry 注册期无方向重叠(dev warn 不触发)', () => {
    // ConverterRegistry.register 在 dev 期对 (src,tgt) 重叠会 console.warn。
    // 默认 registry 设计上各 converter 方向集互斥(DocConverter 跨域桥 vs OfficeConverter
    // 簇内,DOC ∩ OFFICE = ∅;ChainedConverter DOC->pdf vs OfficeConverter OFFICE->pdf),
    // 故装配时不应有任何 warn——一旦未来改动引入意外重叠,此测试即失败。
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    createRegistry(ROOT, stubPrint)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})
