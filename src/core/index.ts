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

import { ConverterRegistry } from './converter-registry'
import { TaskQueue } from './task-queue'
import { ImageConverter } from './converters/image-converter'
import type { QueueOptions } from './task-queue'

/** Build a registry pre-loaded with all MVP (image) converters. */
export function createMvpRegistry(): ConverterRegistry {
  const r = new ConverterRegistry()
  r.register(new ImageConverter())
  return r
}

export function createEngine(options?: QueueOptions): {
  registry: ConverterRegistry
  queue: TaskQueue
} {
  const registry = createMvpRegistry()
  const queue = new TaskQueue(registry, options)
  return { registry, queue }
}
