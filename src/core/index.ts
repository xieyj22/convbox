export { ConverterRegistry } from './converter-registry'
export { TaskQueue } from './task-queue'
export type { QueueOptions } from './task-queue'
export { computeOutputPath } from './output-naming'
export { ImageConverter } from './converters/image-converter'
export type {
  Converter,
  ConversionResult,
  ImageParams,
  TargetSpec,
  Task,
  TaskStatus,
  ProgressEvent
} from './types'

import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { ConverterRegistry } from './converter-registry'
import { TaskQueue } from './task-queue'
import { ImageConverter } from './converters/image-converter'
import { AudioVideoConverter } from './converters/audio-video-converter'
import { DocConverter } from './converters/doc-converter'
import { SubtitleConverter } from './converters/subtitle-converter'
import { IcoConverter } from './converters/ico-converter'
import { OfficeConverter } from './converters/office-converter'
import { PdfHtmlConverter } from './converters/pdf-html-converter'
import { HtmlPdfConverter } from './converters/html-pdf-converter'
import { ChainedConverter } from './converters/chained-converter'
import type { PrintToPdf } from './converters/html-pdf-converter'
import { locateEngines } from './engine-locator'
import type { QueueOptions } from './task-queue'

export type { PrintToPdf } from './converters/html-pdf-converter'

function defaultBaseDir(): string {
  // tests / dev: project root (holds vendor/). Works in vitest (import.meta.url) and main.
  try {
    return join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  } catch {
    return process.cwd()
  }
}

export function createRegistry(enginesBaseDir: string, printToPdf?: PrintToPdf): ConverterRegistry {
  const r = new ConverterRegistry()
  const engines = locateEngines(enginesBaseDir)
  r.register(new ImageConverter(engines))
  r.register(new AudioVideoConverter(engines))
  r.register(new DocConverter(engines))
  r.register(new SubtitleConverter(engines))
  r.register(new IcoConverter(engines))
  if (engines.soffice) r.register(new OfficeConverter(engines.soffice))
  if (engines.pdftohtml) r.register(new PdfHtmlConverter(engines.pdftohtml))
  if (printToPdf) {
    r.register(new HtmlPdfConverter(printToPdf))
    // ChainedConverter 依赖 html->pdf，故在 HtmlPdf 之后注册；懒查找使先后无影响。
    r.register(new ChainedConverter(r))
  }
  return r
}

export function createEngine(options?: QueueOptions, enginesBaseDir?: string, printToPdf?: PrintToPdf): {
  registry: ConverterRegistry
  queue: TaskQueue
} {
  const registry = createRegistry(enginesBaseDir ?? defaultBaseDir(), printToPdf)
  const queue = new TaskQueue(registry, options)
  return { registry, queue }
}
