/* eslint-disable no-console */
/**
 * ConvBox 重型编解码缩放探针（大文件，量化优化杠杆）
 * 用法：npm run bench:large
 *
 * 小 fixture 下一切 <0.5s，看不出真实瓶颈。本脚本用大图(4K)/长视频(10s 720p)压测最重的编解码，
 * 并对两个最大杠杆做 A/B：
 *   - AVIF 的 effort（sharp 默认 4；调低大幅提速，画质损失极小）
 *   - x264 的 -preset（converter 不设→默认 medium；batch 工具用 fast/veryfast 提速）
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { locateEngines } from '../src/core/engine-locator'
import { createRegistry } from '../src/core'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FIX = join(ROOT, 'out', '.bench-fixtures')
const engines = locateEngines(ROOT)
mkdirSync(FIX, { recursive: true })

const fmt = (ms: number) => (ms < 1000 ? `${ms.toFixed(0)}ms` : `${(ms / 1000).toFixed(2)}s`)
const kb = (n: number) => (n < 1024 * 1024 ? `${(n / 1024).toFixed(0)}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`)
async function time<T>(label: string, fn: () => Promise<T>): Promise<{ ms: number; size: number }> {
  const t0 = performance.now()
  const out = await fn()
  const ms = performance.now() - t0
  const size = typeof out === 'string' && existsSync(out) ? statSync(out).size : 0
  console.log(`  ${label.padEnd(34)} ${fmt(ms).padStart(9)}   ${kb(size).padStart(9)}`)
  return { ms, size }
}
// ffmpeg 是同步 spawnSync；包一层让 time() 能测到其执行
async function timeFf(label: string, args: string[], outPath: string): Promise<void> {
  await time(label, async () => { ff(args); return outPath })
}
// sharp pipeline 计时：toFile 返回 OutputInfo（非路径），这里返回 outPath 以便统计产物大小
async function timeSharp(label: string, pipe: sharp.Sharp, outPath: string): Promise<void> {
  await time(label, async () => { await pipe.toFile(outPath); return outPath })
}

function ff(args: string[]): void {
  const r = spawnSync(engines.ffmpeg, ['-y', ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`ffmpeg 失败：${args.join(' ')}\n${r.stderr?.slice(-300)}`)
}

async function ensureLarge(): Promise<{ big4k: string; vid: string }> {
  // 4K 渐变彩图（raw 直构造）
  const big4k = join(FIX, 'big-4k.png')
  if (!existsSync(big4k)) {
    const W = 3840, H = 2160
    const raw = Buffer.alloc(W * H * 3)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3
      raw[i] = (x * 255 / W) | 0; raw[i + 1] = (y * 255 / H) | 0; raw[i + 2] = ((x + y) * 127 / (W + H)) | 0
    }
    await sharp(raw, { raw: { width: W, height: H, channels: 3 } }).png().toFile(big4k)
  }
  // 10s 720p24 测试视频（带音轨）
  const vid = join(FIX, 'big-720p.mp4')
  if (!existsSync(vid)) ff([
    '-f', 'lavfi', '-i', 'testsrc=duration=10:size=1280x720:rate=24',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10',
    '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', vid
  ])
  return { big4k, vid }
}

async function main(): Promise<void> {
  console.log('准备大 fixture（4K 图 + 10s 720p 视频）...')
  const { big4k, vid } = await ensureLarge()
  const out = join(FIX, 'large-out'); mkdirSync(out, { recursive: true })

  console.log('\n================ 图片：4K 源，对比格式与 AVIF effort ================')
  console.log('  配置                              耗时        产物')
  await timeSharp('png→jpeg q80（基线·快）', sharp(big4k).jpeg({ quality: 80 }), join(out, 'a.jpg'))
  await timeSharp('png→webp q80', sharp(big4k).webp({ quality: 80 }), join(out, 'a.webp'))
  await timeSharp('png→avif effort=4（sharp 默认）', sharp(big4k).avif({ quality: 60, effort: 4 }), join(out, 'a-e4.avif'))
  await timeSharp('png→avif effort=2（建议默认）', sharp(big4k).avif({ quality: 60, effort: 2 }), join(out, 'a-e2.avif'))
  await timeSharp('png→avif effort=0（最快）', sharp(big4k).avif({ quality: 60, effort: 0 }), join(out, 'a-e0.avif'))

  console.log('\n---- 产品路径（经 ImageConverter）AVIF before/after ----')
  const imgConv = createRegistry(ROOT).lookup('png', 'avif')!
  await time('converter avif 默认（现 effort=2）', () => imgConv.convert(big4k, 'avif', undefined, join(out, 'c-default.avif')).then(() => join(out, 'c-default.avif')))
  await time('converter avif effort=4（旧默认）', () => imgConv.convert(big4k, 'avif', { effort: 4 }, join(out, 'c-e4.avif')).then(() => join(out, 'c-e4.avif')))

  console.log('\n================ 视频：10s 720p，对比 x264 preset ================')
  console.log('  配置                              耗时        产物')
  await timeFf('mp4→mkv preset=medium（默认）', ['-i', vid, '-c:v', 'libx264', '-preset', 'medium', '-c:a', 'aac', join(out, 'v-medium.mkv')], join(out, 'v-medium.mkv'))
  await timeFf('mp4→mkv preset=fast', ['-i', vid, '-c:v', 'libx264', '-preset', 'fast', '-c:a', 'aac', join(out, 'v-fast.mkv')], join(out, 'v-fast.mkv'))
  await timeFf('mp4→mkv preset=veryfast', ['-i', vid, '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', join(out, 'v-vf.mkv')], join(out, 'v-vf.mkv'))
  await timeFf('mp4→mkv preset=ultrafast（基线）', ['-i', vid, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', join(out, 'v-uf.mkv')], join(out, 'v-uf.mkv'))

  console.log('\n说明：effort↔画质 AVIF 0→8（越高越慢画质越好，4 是 sharp 默认，2 是速度/画质甜点）；')
  console.log('      x264 preset ultrafast→veryslow（越慢压缩率越高，medium 是默认，batch 工具常取 fast/veryfast）。')
}

main().catch(e => { console.error(e); process.exit(1) })
