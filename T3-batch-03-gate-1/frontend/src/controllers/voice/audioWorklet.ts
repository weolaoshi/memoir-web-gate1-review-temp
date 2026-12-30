/**
 * AudioWorklet 模块加载器（T3-BATCH-03 交付门一）。
 *
 * `?worker&url` 由 Vite 将 PCM 处理器 TypeScript 编译为独立 worklet 资源 URL，
 * 开发服务器与生产构建均可用；AudioWorklet 不可用时如实抛出，不做静默降级。
 */
import workletModuleUrl from './pcm-processor.worklet.ts?worker&url'

import { PCM_WORKLET_PROCESSOR_NAME } from './pcm-processor.worklet'

export const DEFAULT_PCM_WORKLET_URL: string = workletModuleUrl

export interface AudioWorkletHost {
  readonly audioWorklet?: {
    addModule(moduleURL: string): Promise<void>
  }
}

export function resolvePcmWorkletUrl(): string {
  return DEFAULT_PCM_WORKLET_URL
}

export async function loadPcmWorklet(
  context: AudioWorkletHost,
  moduleUrl: string = DEFAULT_PCM_WORKLET_URL,
): Promise<void> {
  if (!context.audioWorklet || typeof context.audioWorklet.addModule !== 'function') {
    throw new Error('AudioWorklet is unavailable')
  }
  await context.audioWorklet.addModule(moduleUrl)
}

export { PCM_WORKLET_PROCESSOR_NAME }
