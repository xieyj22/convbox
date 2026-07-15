/**
 * Parse one line of ffmpeg `-progress pipe:1` output.
 * Returns elapsed seconds when the line is `out_time_us=<microseconds>`, else null.
 */
export function parseOutTimeUs(line: string): number | null {
  const m = /^out_time_us=(\d+)/.exec(line.trim())
  return m ? Number(m[1]) / 1_000_000 : null
}
