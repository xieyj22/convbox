/* eslint-disable no-console */
/**
 * ConvBox 全量转换基准
 * 用法：npm run bench   (或 npx tsx scripts/bench.ts)
 *
 * 生成小 fixture（256px 图 / 2s 音视频 / 短 md），缓存于 out/.bench-fixtures/（gitignored），
 * 遍历 ConverterRegistry 全部注册方向，逐个直调 converter.convert()（默认 params，即用户不改参数的常态），
 * 串行计时（排除并发干扰），输出按耗时排序的表格并标记慢转换。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, statSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { locateEngines } from '../src/core/engine-locator'
import { createEngine } from '../src/core'
import type { Converter } from '../src/core/types'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FIX = join(ROOT, 'out', '.bench-fixtures')
const engines = locateEngines(ROOT)

// ---------- fixture generation ----------
const SIZE = 256 // px；够让编解码工作主导、又不至于让 avif 等慢格式拖垮整批

function ff(args: string[]): void {
  const r = spawnSync(engines.ffmpeg, ['-y', ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`ffmpeg 生成 fixture 失败：${args.join(' ')}\n${r.stderr?.slice(-400)}`)
}

function pandoc(args: string[]): void {
  const r = spawnSync(engines.pandoc, args, { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`pandoc 生成 fixture 失败：${args.join(' ')}\n${r.stderr?.slice(-400)}`)
}

async function ensureFixtures(): Promise<void> {
  mkdirSync(FIX, { recursive: true })
  const base = join(FIX, 'base.png')
  if (!existsSync(base)) {
    // 256x256 渐变彩图（raw 像素直构造：快、确定、非纯色，避免无损格式体积为 0 干扰计时）
    const raw = Buffer.alloc(SIZE * SIZE * 3)
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 3
      raw[i] = (x * 255 / SIZE) | 0
      raw[i + 1] = (y * 255 / SIZE) | 0
      raw[i + 2] = ((x + y) * 127 / SIZE) | 0
    }
    await sharp(raw, { raw: { width: SIZE, height: SIZE, channels: 3 } }).png().toFile(base)
  }

  // 图片源（jpeg→jpg、tiff→tif 别名在外层处理；bmp 用 ffmpeg 生成因 sharp 不能写 bmp）
  const imgConversions: Array<[string, string]> = [
    ['jpg', 'jpeg'], ['png', 'png'], ['webp', 'webp'], ['avif', 'avif'],
    ['gif', 'gif'], ['tif', 'tiff']
  ]
  for (const [name, fmt] of imgConversions) {
    const p = join(FIX, `s.${name}`)
    if (!existsSync(p)) await sharp(base).toFormat(fmt as sharp.FormatEnum).toFile(p)
  }
  const bmp = join(FIX, 's.bmp')
  if (!existsSync(bmp)) ff(['-i', base, '-c:v', 'bmp', bmp])

  // svg 源：sharp 不能写 svg（无矢量输出），直接落一份 256x256 的 XML 文本作 fixture
  const svg = join(FIX, 's.svg')
  if (!existsSync(svg)) {
    writeFileSync(
      svg,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">` +
        `<rect width="100%" height="100%" fill="#1f2733"/>` +
        Array.from({ length: 8 }, (_, i) =>
          `<rect x="${i * 32}" y="0" width="32" height="${SIZE}" fill="hsl(${i * 45},80%,55%)"/>`).join('') +
        `<circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${SIZE / 4}" fill="#fff"/>` +
        `</svg>`
    )
  }

  // 音频源：wav 用 sine 生成，其余由 wav 转
  const wav = join(FIX, 's.wav')
  if (!existsSync(wav)) ff(['-f', 'lavfi', '-i', `sine=frequency=440:duration=2`, '-ar', '44100', wav])
  const acodec: Record<string, string> = { mp3: 'libmp3lame', m4a: 'aac', flac: 'flac', ogg: 'libvorbis', opus: 'libopus', aac: 'aac' }
  for (const ext of ['mp3', 'm4a', 'flac', 'ogg', 'opus', 'aac']) {
    const p = join(FIX, `s.${ext}`)
    if (!existsSync(p)) ff(['-i', wav, '-c:a', acodec[ext], p])
  }

  // 视频源：mp4 用 testsrc + sine 生成（必须带音轨，否则 video→audio 无可抽），其余由 mp4 转
  const mp4 = join(FIX, 's.mp4')
  if (!existsSync(mp4)) ff([
    '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=24',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', mp4
  ])
  for (const ext of ['mkv', 'mov', 'avi', 'ts']) {
    const p = join(FIX, `s.${ext}`)
    if (!existsSync(p)) {
      if (ext === 'avi') ff(['-i', mp4, '-c:v', 'msmpeg4v2', '-c:a', 'libmp3lame', p])
      else ff(['-i', mp4, '-c', 'copy', p]) // 源已是 h264/aac/yuv420p，mkv/mov/ts 直接 remux
    }
  }
  // webm 源：不能 copy h264，重编 vp9+opus
  const webm = join(FIX, 's.webm')
  if (!existsSync(webm)) ff(['-i', mp4, '-c:v', 'libvpx-vp9', '-crf', '31', '-b:v', '0', '-c:a', 'libopus', '-shortest', webm])

  // 文档源：手写 md，其余由 pandoc 转
  const md = join(FIX, 's.md')
  if (!existsSync(md)) {
    writeFileSync(md, `# 测试标题\n\n这是 ConvBox 基准测试文档。\n\n## 第二节\n\n- 要点一\n- 要点二\n\n正文段落，含 **加粗** 与 *斜体*。\n\n`)
  }
  for (const ext of ['html', 'docx', 'epub', 'rtf', 'txt', 'latex']) {
    const p = join(FIX, `s.${ext}`)
    if (!existsSync(p)) pandoc([md, '-o', p])
  }

  // 新文档源（v2 +7）：typst 等需显式 -t（扩展名推断失败），统一带 -f markdown -t <id>
  const docNew: Record<string, string> = { odt: 'odt', pptx: 'pptx', rst: 'rst', org: 'org', typst: 'typst', ipynb: 'ipynb', asciidoc: 'asciidoc' }
  for (const [ext, id] of Object.entries(docNew)) {
    const p = join(FIX, `s.${ext}`)
    if (!existsSync(p)) pandoc([md, '-f', 'markdown', '-t', id, '-o', p])
  }

  // 字幕源：srt 手写文本，其余由 ffmpeg 转
  const srt = join(FIX, 's.srt')
  if (!existsSync(srt)) {
    writeFileSync(srt, '1\n00:00:01,000 --> 00:00:02,000\n测试字幕\n\n2\n00:00:02,500 --> 00:00:04,000\n第二行\n\n')
  }
  const subCodec: Record<string, string> = { vtt: 'webvtt', ass: 'ass', ssa: 'ass' }
  for (const ext of ['vtt', 'ass', 'ssa']) {
    const p = join(FIX, `s.${ext}`)
    if (!existsSync(p)) ff(['-i', srt, '-c:s', subCodec[ext], p])
  }
  // 注：heic 源无编码器无法生成 fixture，bench 中以 no-fixture 跳过（见 fixtureFor）。
}

const ALIAS: Record<string, string> = { jpeg: 'jpg', tiff: 'tif' }
function fixtureFor(ext: string): string | null {
  const e = ALIAS[ext] ?? ext
  const p = join(FIX, `s.${e}`)
  return existsSync(p) ? p : null // heic 等无 fixture 的源返回 null，主循环跳过
}

function domainOf(ext: string): string {
  if (['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg', 'heic'].includes(ext)) return 'img'
  if (['mp3', 'wav', 'm4a', 'flac', 'ogg', 'opus', 'aac'].includes(ext)) return 'audio'
  if (['mp4', 'mkv', 'mov', 'avi', 'ts', 'webm'].includes(ext)) return 'video'
  if (['srt', 'vtt', 'ass', 'ssa', 'sub'].includes(ext)) return 'sub'
  return 'doc'
}

// ---------- benchmark ----------
interface Row { src: string; tgt: string; dom: string; ms: number; ok: boolean; size: number; err?: string }

async function main(): Promise<void> {
  console.log('准备 fixture...')
  await ensureFixtures()
  console.log(`fixture 就绪 @ ${FIX}\n`)

  const { registry } = createEngine({}, ROOT)
  const dirs = registry.directions()
  console.log(`注册方向共 ${dirs.length} 个，开始串行基准（默认参数）...\n`)

  const out = mkdtempSync(join(tmpdir(), 'convbox-bench-'))
  const rows: Row[] = []
  let done = 0
  for (const [src, tgt] of dirs) {
    const converter: Converter | undefined = registry.lookup(src, tgt)
    const fixture = fixtureFor(src)
    if (!fixture) {
      // 无 fixture（如 heic 无编码器）——记为跳过，不崩溃
      rows.push({ src, tgt, dom: domainOf(src) + '→' + domainOf(tgt), ms: 0, ok: false, size: 0, err: 'no fixture (skip)' })
      done++
      continue
    }
    const outPath = join(out, `${src}_to_${tgt}.${tgt}`)
    const t0 = performance.now()
    try {
      await converter!.convert(fixture, tgt, undefined, outPath)
      const ms = performance.now() - t0
      const size = existsSync(outPath) ? statSync(outPath).size : 0
      rows.push({ src, tgt, dom: domainOf(src) + '→' + domainOf(tgt), ms, ok: true, size })
    } catch (e) {
      const ms = performance.now() - t0
      rows.push({ src, tgt, dom: domainOf(src) + '→' + domainOf(tgt), ms, ok: false, size: 0, err: (e as Error).message.slice(0, 80) })
    }
    done++
    if (done % 20 === 0) console.log(`  ...${done}/${dirs.length}`)
  }

  // ---------- report ----------
  const ok = rows.filter(r => r.ok)
  const fail = rows.filter(r => !r.ok)
  const slow = [...ok].sort((a, b) => b.ms - a.ms)

  const fmt = (ms: number): string => {
    if (ms < 1000) return `${ms.toFixed(0)}ms`
    return `${(ms / 1000).toFixed(2)}s`
  }
  const kb = (n: number): string => (n < 1024 ? `${n}B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`)
  const flag = (ms: number): string => (ms >= 3000 ? '🔴' : ms >= 1000 ? '⚠️ ' : '   ')

  console.log('\n================ 全量转换基准结果 ================')
  console.log(`成功 ${ok.length} / ${rows.length}，失败 ${fail.length}。产物临时目录：${out}\n`)

  console.log('---- 最慢 25 个（🔴≥3s ⚠️≥1s）----')
  console.log('  方向              耗时      产物大小   域')
  for (const r of slow.slice(0, 25)) {
    const dir = `${r.src}→${r.tgt}`.padEnd(15)
    console.log(`${flag(r.ms)} ${dir} ${fmt(r.ms).padStart(8)}   ${kb(r.size).padStart(8)}   ${r.dom}`)
  }

  // 按域汇总
  console.log('\n---- 按域汇总（仅成功）----')
  const byDom = new Map<string, { n: number; total: number; max: number; maxDir: string }>()
  for (const r of ok) {
    const d = r.dom
    const cur = byDom.get(d) ?? { n: 0, total: 0, max: 0, maxDir: '' }
    cur.n++; cur.total += r.ms
    if (r.ms > cur.max) { cur.max = r.ms; cur.maxDir = `${r.src}→${r.tgt}` }
    byDom.set(d, cur)
  }
  console.log('  域         数量   平均      最大(方向)')
  for (const [d, s] of [...byDom.entries()].sort((a, b) => b[1].total / b[1].n - a[1].total / a[1].n)) {
    console.log(`  ${d.padEnd(10)} ${String(s.n).padStart(4)}   ${fmt(s.total / s.n).padStart(8)}   ${fmt(s.max).padStart(8)}  ${s.maxDir}`)
  }

  if (fail.length) {
    console.log('\n---- 失败列表 ----')
    for (const r of fail) console.log(`  ✗ ${r.src}→${r.tgt}  (${fmt(r.ms)})  ${r.err}`)
  }
  console.log('\n==================================================')
}

main().catch(e => { console.error(e); process.exit(1) })
