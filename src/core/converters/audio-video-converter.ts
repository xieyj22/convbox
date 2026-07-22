import { spawn } from 'node:child_process'
import type { EnginePaths } from '../engine-locator'
import { parseOutTimeUs, parseDurationFromStderr } from '../progress-parser'
import { abortOnSignal } from '../abort'
import { VIDEO_ENCODERS } from '../types'
import type { Converter, ConversionResult, VideoParams, AudioParams } from '../types'

// essentials ffmpeg build → libx264/aac only. v2 (full build) adds webm/opus.
const VIDEO = ['mp4', 'mkv', 'mov', 'avi', 'ts', 'webm']
const AUDIO = ['mp3', 'wav', 'm4a', 'flac', 'ogg', 'opus', 'aac']

function buildDirections(): Array<[string, string]> {
  const srcs = [...VIDEO, ...AUDIO]
  const tgts = [...VIDEO, ...AUDIO]
  const dirs: Array<[string, string]> = []
  for (const s of srcs) {
    for (const t of tgts) {
      if (s === t) continue
      // audio -> video is not meaningful; skip
      if (AUDIO.includes(s) && VIDEO.includes(t)) continue
      dirs.push([s, t])
    }
  }
  return dirs
}

export class AudioVideoConverter implements Converter {
  readonly directions = buildDirections()
  constructor(private engines: EnginePaths) {}

  async convert(
    inputPath: string,
    targetExt: string,
    params: VideoParams | AudioParams | undefined,
    outputPath: string,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    const ext = targetExt.replace(/^\./, '').toLowerCase()
    const isVideo = VIDEO.includes(ext)
    const args: string[] = ['-y', '-i', inputPath]
    if (isVideo) {
      const vp = (params ?? {}) as VideoParams
      if (ext === 'webm') {
        // webm 容器只收 VP8/VP9 + Opus/Vorbis；libx264/aac 会被拒。用 VP9(CRF) + Opus。
        args.push('-c:v', 'libvpx-vp9', '-crf', String(vp.crf ?? 31), '-b:v', '0')
        if (vp.resolution) args.push('-vf', `scale=${vp.resolution}:-2`)
        args.push('-c:a', 'libopus')
      } else {
        const enc = vp.encoder ?? 'x264'
        const codec = VIDEO_ENCODERS[enc].codec
        if (enc === 'av1') {
          // av1 默认 CRF 35(见表);-b:v 0 让 CRF 主导质量(libaom 要求)
          args.push('-c:v', codec, '-crf', String(vp.crf ?? VIDEO_ENCODERS[enc].defaultCrf), '-b:v', '0')
        } else {
          // x264/x265 不强制默认 CRF(用 ffmpeg 各自默认),仅当用户指定时加 -crf
          args.push('-c:v', codec)
          if (vp.preset) args.push('-preset', vp.preset)
          if (vp.crf !== undefined) args.push('-crf', String(vp.crf))
        }
        if (vp.resolution) args.push('-vf', `scale=${vp.resolution}:-2`)
        args.push('-c:a', 'aac')
        if (vp.audioBitrate) args.push('-b:a', vp.audioBitrate)
      }
    } else {
      const ap = (params ?? {}) as AudioParams
      args.push('-vn')
      if (ap.bitrate) args.push('-b:a', ap.bitrate)
      if (ap.sampleRate) args.push('-ar', String(ap.sampleRate))
    }
    args.push('-progress', 'pipe:1', '-nostats', outputPath)

    return new Promise<ConversionResult>((resolve, reject) => {
      const p = spawn(this.engines.ffmpeg, args)
      abortOnSignal(p, signal) // 取消即杀进程（Bug①）
      let stderr = ''
      // 从 ffmpeg 自身 stderr 头部的 `Duration:` 行解析总时长，省掉一次 ffprobe spawn（~100ms/转换）。
      // ffmpeg 在编码开始前就打印此行，故首个 stdout 进度 tick 到达时 duration 已就绪。
      let duration = 0
      p.stdout.setEncoding('utf8')
      p.stderr.setEncoding('utf8')
      p.stdout.on('data', (chunk: string) => {
        if (!onProgress || !duration) return
        for (const line of chunk.split(/\r?\n/)) {
          const sec = parseOutTimeUs(line)
          if (sec !== null) onProgress(Math.min(1, sec / duration))
        }
      })
      p.stderr.on('data', (d: string) => {
        stderr += d
        if (stderr.length > 4000) stderr = stderr.slice(-4000)
        if (!duration) {
          for (const line of d.split(/\r?\n/)) {
            const dur = parseDurationFromStderr(line)
            if (dur) {
              duration = dur
              break
            }
          }
        }
      })
      p.on('error', reject)
      p.on('close', (code) => {
        if (code === 0) {
          onProgress?.(1)
          resolve({ outputPath })
        } else {
          reject(new Error(`ffmpeg 失败 (code ${code})：${stderr.slice(-500)}`))
        }
      })
    })
  }
}
