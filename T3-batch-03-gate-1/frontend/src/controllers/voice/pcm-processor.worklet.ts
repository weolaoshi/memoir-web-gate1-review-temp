/**
 * AudioWorklet PCM 处理器与纯函数重采样/编码核心（T3-BATCH-03 交付门一）。
 *
 * - 输入：浏览器 getUserMedia 实际采样率（常见 44.1 kHz / 48 kHz）、多声道 Float32；
 * - 输出：16 kHz / mono / int16 小端 / 20 ms 320 采样 = 640 字节 PCM 帧；
 * - 纯逻辑 `PcmResampler` 可在 jsdom 单元测试中直接验证，不依赖 AudioWorkletGlobalScope；
 * - 本文件在 AudioWorklet 模块上下文中执行时自动注册 `memoir-pcm-processor`。
 *
 * 注意：本文件不包含任何网络请求、不记录音频内容、不改变已通过复审的状态机与浏览器麦克风适配器。
 */

export const PCM_TARGET_SAMPLE_RATE = 16000
export const PCM_INPUT_FRAME_MS = 20
export const PCM_INPUT_FRAME_SAMPLES = (PCM_TARGET_SAMPLE_RATE * PCM_INPUT_FRAME_MS) / 1000 // 320
export const PCM_INPUT_FRAME_BYTES = PCM_INPUT_FRAME_SAMPLES * 2 // 640
export const PCM_WORKLET_PROCESSOR_NAME = 'memoir-pcm-processor'

/**
 * 有状态线性插值重采样器：跨 AudioWorklet 块保持相位连续，避免块边界咔哒声。
 */
export class PcmResampler {
  private readonly sourceRate: number
  private readonly targetRate: number
  private readonly sourceSamples: number[] = []
  private baseIndex = 0
  private nextOutputIndex = 0

  constructor(sourceRate: number, targetRate: number = PCM_TARGET_SAMPLE_RATE) {
    if (!Number.isFinite(sourceRate) || sourceRate <= 0) {
      throw new Error('invalid source sample rate')
    }
    if (!Number.isFinite(targetRate) || targetRate <= 0) {
      throw new Error('invalid target sample rate')
    }
    this.sourceRate = sourceRate
    this.targetRate = targetRate
  }

  /** 输入单声道 Float32 采样块，返回按 targetRate 重采样后的连续输出块。 */
  pushMono(input: Float32Array): Float32Array {
    for (let i = 0; i < input.length; i += 1) {
      this.sourceSamples.push(Number.isFinite(input[i]) ? input[i] : 0)
    }
    const ratio = this.sourceRate / this.targetRate
    const output: number[] = []

    while (true) {
      const sourcePosition = this.nextOutputIndex * ratio
      const leftIndex = Math.floor(sourcePosition)
      if (leftIndex + 1 >= this.baseIndex + this.sourceSamples.length) break
      const left = this.sourceSamples[leftIndex - this.baseIndex]
      const right = this.sourceSamples[leftIndex + 1 - this.baseIndex]
      const fraction = sourcePosition - leftIndex
      output.push(left + (right - left) * fraction)
      this.nextOutputIndex += 1
    }

    // 丢弃已不再需要的最早源采样，保持缓冲有界
    const keepFrom = Math.max(0, Math.floor((this.nextOutputIndex * ratio) - 2))
    const drop = keepFrom - this.baseIndex
    if (drop > 0) {
      this.sourceSamples.splice(0, drop)
      this.baseIndex = keepFrom
    }
    return Float32Array.from(output)
  }

  /** 把 Float32 采样编码为 int16 小端字节；超界截断到 [-1, 1]。 */
  static encodeInt16LE(samples: Float32Array): Uint8Array {
    const bytes = new Uint8Array(samples.length * 2)
    const view = new DataView(bytes.buffer)
    for (let i = 0; i < samples.length; i += 1) {
      const value = Number.isFinite(samples[i]) ? samples[i] : 0
      const clamped = Math.max(-1, Math.min(1, value))
      const int16 = Math.round(clamped < 0 ? clamped * 32768 : clamped * 32767)
      view.setInt16(i * 2, int16, true)
    }
    return bytes
  }
}

/** 多声道 Float32 输入降为单声道（各声道算术平均）。 */
export function downmixToMono(input: readonly Float32Array[]): Float32Array {
  if (input.length === 0) return new Float32Array(0)
  const length = input[0].length
  const mono = new Float32Array(length)
  for (let channel = 0; channel < input.length; channel += 1) {
    const data = input[channel]
    if (!data) continue
    for (let i = 0; i < length; i += 1) {
      mono[i] += Number.isFinite(data[i]) ? data[i] : 0
    }
  }
  for (let i = 0; i < length; i += 1) {
    mono[i] /= input.length
  }
  return mono
}

export interface WorkletPortLike {
  postMessage(message: unknown, transfer?: Transferable[]): void
  onmessage: ((event: MessageEvent) => void) | null
  close(): void
}

export interface WorkletProcessorBase {
  readonly port: WorkletPortLike
  process(inputs: Float32Array[][]): boolean
}

export interface WorkletGlobalScopeLike {
  sampleRate?: number
  registerProcessor?: (name: string, processorCtor: new (options?: unknown) => WorkletProcessorBase) => void
  AudioWorkletProcessor?: new () => WorkletProcessorBase
}

/** 生成 AudioWorkletProcessor 子类；在普通主线程/测试环境下不依赖 AudioWorkletGlobalScope。 */
export function createPcmWorkletProcessorClass(scope: WorkletGlobalScopeLike): new (options?: unknown) => WorkletProcessorBase {
  const Base = scope.AudioWorkletProcessor
  if (!Base) {
    throw new Error('AudioWorkletProcessor is unavailable')
  }
  const sourceRate = scope.sampleRate
  if (typeof sourceRate !== 'number' || sourceRate <= 0) {
    throw new Error('AudioWorklet sampleRate is unavailable')
  }
  const fixedSourceRate: number = sourceRate

  return class MemoirPcmProcessor extends Base {
    private readonly _resampler: PcmResampler
    private readonly _frameSamples: number[] = []

    constructor(options?: unknown) {
      super()
      const processorOptions = (options as { processorOptions?: { targetSampleRate?: number } } | undefined)?.processorOptions
      const targetRate = processorOptions?.targetSampleRate ?? PCM_TARGET_SAMPLE_RATE
      this._resampler = new PcmResampler(fixedSourceRate, targetRate)
    }

    process(inputs: Float32Array[][]): boolean {
      const firstInput = inputs[0]
      if (!firstInput || firstInput.length === 0) return true
      const resampled = this._resampler.pushMono(downmixToMono(firstInput))
      for (let i = 0; i < resampled.length; i += 1) {
        this._frameSamples.push(resampled[i])
        if (this._frameSamples.length >= PCM_INPUT_FRAME_SAMPLES) {
          const frame = Float32Array.from(this._frameSamples.splice(0, PCM_INPUT_FRAME_SAMPLES))
          const pcm = PcmResampler.encodeInt16LE(frame)
          this.port.postMessage({ type: 'pcm', pcm: pcm.buffer }, [pcm.buffer])
        }
      }
      return true
    }
  }
}

/** 在 AudioWorkletGlobalScope 中注册处理器；主线程导入时无副作用。 */
export function registerPcmWorkletProcessor(scope: WorkletGlobalScopeLike = globalThis as WorkletGlobalScopeLike): void {
  if (typeof scope.registerProcessor !== 'function') return
  scope.registerProcessor(PCM_WORKLET_PROCESSOR_NAME, createPcmWorkletProcessorClass(scope))
}

registerPcmWorkletProcessor()
