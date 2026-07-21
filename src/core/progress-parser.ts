/**
 * Parse one line of ffmpeg `-progress pipe:1` output.
 * Returns elapsed seconds when the line is `out_time_us=<microseconds>`, else null.
 */
export function parseOutTimeUs(line: string): number | null {
  const m = /^out_time_us=(\d+)/.exec(line.trim())
  return m ? Number(m[1]) / 1_000_000 : null
}

/**
 * Parse a line of ffmpeg stderr for the input `Duration: HH:MM:SS.xx` header.
 * Returns total seconds (e.g. 01:02:03.50 → 3723.5), or null if the line is
 * not a Duration header or the duration is N/A. Lets us read duration from the
 * same ffmpeg process instead of spawning a separate ffprobe.
 */
export function parseDurationFromStderr(line: string): number | null {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line)
  if (!m) return null
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
}
