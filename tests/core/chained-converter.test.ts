import { describe, it, expect } from 'vitest'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ConverterRegistry } from '../../src/core/converter-registry'
import { ChainedConverter } from '../../src/core/converters/chained-converter'
import type { Converter } from '../../src/core/types'

// 记录调用顺序 + 产出假文件的 stub converter。
function recorder(name: string, writeTag: string): { conv: Converter; calls: string[] } {
  const calls: string[] = []
  const conv: Converter = {
    directions: [],
    async convert(_input, _tgt, _params, outputPath) {
      calls.push(name)
      writeFileSync(outputPath, writeTag, 'utf8')
      return { outputPath }
    }
  }
  return { conv, calls }
}

let seq = 0
function tmpFile(ext: string): string {
  return join(tmpdir(), `cbox-chain-${process.pid}-${seq++}.${ext}`)
}

describe('ChainedConverter', () => {
  it('声明纯文本 doc -> pdf 方向（不含 html 直连、不含已迁出的 Office 簇）', () => {
    const r = new ConverterRegistry()
    const c = new ChainedConverter(r)
    expect(c.directions.some(([s, t]) => s === 'md' && t === 'pdf')).toBe(true)
    // docx 已迁往 OFFICE 簇(T2),docx->pdf 归 T3 OfficeConverter,不再经 html 链
    expect(c.directions.some(([s, t]) => s === 'docx' && t === 'pdf')).toBe(false)
    expect(c.directions.some(([s, t]) => s === 'html' && t === 'pdf')).toBe(false)
  })

  it('convert 经 src->html->pdf 两步，中间文件清理', async () => {
    const r = new ConverterRegistry()
    const step1 = recorder('md->html', '<html>')
    const step2 = recorder('html->pdf', '%PDF')
    r.register({ directions: [['md', 'html']], convert: step1.conv.convert })
    r.register({ directions: [['html', 'pdf']], convert: step2.conv.convert })

    const input = tmpFile('md')
    const out = tmpFile('pdf')
    writeFileSync(input, '# x\n', 'utf8')

    await new ChainedConverter(r).convert(input, 'pdf', undefined, out)
    expect(step1.calls).toEqual(['md->html'])
    expect(step2.calls).toEqual(['html->pdf'])
    expect(readFileSync(out, 'utf8')).toBe('%PDF')
  })

  it('中间 html 临时文件已删除（finally 清理）', async () => {
    const r = new ConverterRegistry()
    let htmlTmpPath = ''
    r.register({
      directions: [['md', 'html']],
      async convert(_i, _t, _p, outputPath) {
        htmlTmpPath = outputPath
        writeFileSync(outputPath, '<html>', 'utf8')
        return { outputPath }
      }
    })
    r.register({
      directions: [['html', 'pdf']],
      async convert(_i, _t, _p, outputPath) {
        writeFileSync(outputPath, '%PDF', 'utf8')
        return { outputPath }
      }
    })
    const input = tmpFile('md')
    const out = tmpFile('pdf')
    writeFileSync(input, '# x\n', 'utf8')
    await new ChainedConverter(r).convert(input, 'pdf', undefined, out)
    expect(htmlTmpPath).toBeTruthy()
    expect(existsSync(htmlTmpPath)).toBe(false)
  })

  it('第一步失败时不调第二步，抛带阶段信息错误', async () => {
    const r = new ConverterRegistry()
    r.register({
      directions: [['md', 'html']],
      async convert() { throw new Error('pandoc boom') }
    })
    const step2 = recorder('html->pdf', '%PDF')
    r.register({ directions: [['html', 'pdf']], convert: step2.conv.convert })

    const input = tmpFile('md')
    writeFileSync(input, '# x\n', 'utf8')

    await expect(
      new ChainedConverter(r).convert(input, 'pdf', undefined, tmpFile('pdf'))
    ).rejects.toThrow(/doc -> pdf/)
    expect(step2.calls.length).toBe(0)
  })

  it('缺少 html->pdf 步骤时抛清晰错误', async () => {
    const r = new ConverterRegistry()
    r.register({ directions: [['md', 'html']], async convert(_i, _t, _p, o) { return { outputPath: o } } })
    const input = tmpFile('md')
    writeFileSync(input, '# x\n', 'utf8')
    await expect(
      new ChainedConverter(r).convert(input, 'pdf', undefined, tmpFile('pdf'))
    ).rejects.toThrow(/html -> pdf/)
  })

  it('signal 透传给子步（cancel 可杀链式 doc→pdf）', async () => {
    const r = new ConverterRegistry()
    let step1Signal: AbortSignal | undefined
    let step2Ran = false
    r.register({
      directions: [['md', 'html']],
      async convert(_i, _t, _p, outputPath, _onProgress, signal) {
        step1Signal = signal
        return new Promise((_resolve, reject) => {
          if (!signal || signal.aborted) return reject(new Error('aborted'))
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        })
      }
    })
    r.register({
      directions: [['html', 'pdf']],
      async convert(_i, _t, _p, outputPath) { step2Ran = true; writeFileSync(outputPath, '%PDF'); return { outputPath } }
    })
    const controller = new AbortController()
    const input = tmpFile('md'); writeFileSync(input, '# x\n', 'utf8')
    const p = new ChainedConverter(r).convert(input, 'pdf', undefined, tmpFile('pdf'), undefined, controller.signal)
    setTimeout(() => controller.abort(), 30)
    await expect(p).rejects.toThrow(/doc -> pdf/)
    expect(step1Signal).toBe(controller.signal) // 信号真的传到 step1
    expect(step2Ran).toBe(false)                // step1 被 abort 后 step2 不跑
  })
})
