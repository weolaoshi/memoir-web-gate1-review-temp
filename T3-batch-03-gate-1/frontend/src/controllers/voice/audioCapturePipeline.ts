/**
 * 浏览器麦克风采集与 16 kHz / 20 ms / 640 B PCM 实时发送管线（T3-BATCH-03 交付门一）。
 *
 * - 复用 `BrowserVoiceAdapter` 的既有设计原则（只在 start 时申请权限、逐轨释放、异步竞态保护），
 *   但不修改 `BrowserVoiceAdapter` 本身；
 * - AudioWorklet 负责实际采样率重采样、mono 降混与 int16 小端编码；
 * - 主线程按 20 ms 定时节奏每次最多派发 1 帧 640 B，绝不批量突发发送；
 * - `startCaptureAndBridge` 统一编排麦克风授权、令牌获取与 WebSocket 建连三个并行异步环节，
 *   任一环节失败或取消/离页时清理全部资源，不留仍在录音的 MediaStreamTrack。
 */
import { DEFAULT_PCM_WORKLET_URL, loadPcmWorklet, PCM_WORKLET_PROCESSOR_NAME } from './audioWorklet'
import { PCM_INPUT_FRAME_BYTES, PCM_INPUT_FRAME_MS } from './pcm-processor.worklet'
import { RealtimeBridgeClient, RealtimeBridgeError, type RealtimeBridgeConnectResult } from './realtimeBridgeClient'

export interface AudioCapturePipelineOptions {
  readonly getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>
  readonly createAudioContext?: () => AudioContext
  readonly workletModuleUrl?: string
  readonly frameIntervalMs?: number
  readonly maxBufferedFrames?: number
  readonly onFrame: (pcm: Uint8Array) => void | Promise<void>
  readonly onError?: (error: Error) => void
}

export interface AudioCaptureStatus {
  readonly running: boolean
  readonly capturedFrames: number
}

interface WorkletPortLike {
  onmessage: ((event: MessageEvent) => void) | null
  close?: () => void
}

interface AudioWorkletNodeLike {
  readonly port: WorkletPortLike
  connect(destination: AudioNode): void
  disconnect(): void
}

interface MediaStreamAudioSourceLike {
  connect(destination: AudioNode): void
  disconnect(): void
}

interface AudioContextLike {
  readonly audioWorklet?: { addModule(url: string): Promise<void> }
  createMediaStreamSource(stream: MediaStream): MediaStreamAudioSourceLike
  createAudioWorkletNode(
    name: string,
    options?: { numberOfInputs?: number; numberOfOutputs?: number; processorOptions?: unknown },
  ): AudioWorkletNodeLike
  close(): Promise<void>
}

export class AudioCapturePipeline {
  private readonly options: AudioCapturePipelineOptions
  private readonly frameIntervalMs: number
  private readonly maxBufferedFrames: number
  private stream: MediaStream | null = null
  private context: AudioContextLike | null = null
  private source: MediaStreamAudioSourceLike | null = null
  private node: AudioWorkletNodeLike | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private pendingBytes = new Uint8Array(0)
  private sending = false
  private running = false
  private requestToken = 0
  private capturedFrames = 0

  constructor(options: AudioCapturePipelineOptions) {
    this.options = options
    this.frameIntervalMs = options.frameIntervalMs ?? PCM_INPUT_FRAME_MS
    this.maxBufferedFrames = options.maxBufferedFrames ?? 3
  }

  get status(): AudioCaptureStatus {
    return { running: this.running, capturedFrames: this.capturedFrames }
  }

  /** 并行异步授权竞态保护：迟到的 MediaStream 立即逐轨释放，不留录音轨。 */
  async start(signal?: AbortSignal): Promise<void> {
    const token = ++this.requestToken
    if (signal?.aborted) {
      throw new RealtimeBridgeError('VOICE_CAPTURE_ABORTED', 'recoverable', '麦克风采集已取消')
    }
    const secure = typeof globalThis.isSecureContext === 'boolean' ? globalThis.isSecureContext : true
    if (!secure) {
      throw new RealtimeBridgeError('INSECURE_CONTEXT', 'fatal', '当前页面不支持安全语音连接')
    }
    const mediaDevices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices
    const getUserMedia = this.options.getUserMedia ?? (
      mediaDevices && typeof mediaDevices.getUserMedia === 'function'
        ? (constraints: MediaStreamConstraints) => mediaDevices.getUserMedia(constraints)
        : null
    )
    if (!getUserMedia) {
      throw new RealtimeBridgeError('MIC_UNSUPPORTED', 'fatal', '当前浏览器不支持麦克风采集')
    }
    let stream: MediaStream
    try {
      stream = await getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    } catch {
      throw new RealtimeBridgeError('MIC_PERMISSION_DENIED', 'fatal', '无法使用麦克风')
    }

    // 异步授权期间已取消、已停止或已有更新的请求：立即释放迟到流
    if (token !== this.requestToken || signal?.aborted || this.running) {
      releaseTracks(stream)
      if (signal?.aborted || token !== this.requestToken) {
        throw new RealtimeBridgeError('VOICE_CAPTURE_ABORTED', 'recoverable', '麦克风采集已取消')
      }
      return
    }

    try {
      const AudioContextCtor = this.options.createAudioContext ?? (() => new AudioContext())
      const context = AudioContextCtor() as unknown as AudioContextLike
      this.context = context
      await loadPcmWorklet(context, this.options.workletModuleUrl ?? DEFAULT_PCM_WORKLET_URL)
      if (token !== this.requestToken || signal?.aborted) {
        releaseTracks(stream)
        await closeContext(context)
        this.context = null
        throw new RealtimeBridgeError('VOICE_CAPTURE_ABORTED', 'recoverable', '麦克风采集已取消')
      }

      const source = context.createMediaStreamSource(stream)
      const node = context.createAudioWorkletNode(PCM_WORKLET_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        processorOptions: { targetSampleRate: 16000 },
      })
      this.stream = stream
      this.source = source
      this.node = node
      node.port.onmessage = (event: MessageEvent) => this.handleWorkletMessage(event.data)
      source.connect(node as unknown as AudioNode)
      this.running = true
      this.startTimer()
    } catch (error) {
      releaseTracks(stream)
      await this.releaseResources()
      if (error instanceof RealtimeBridgeError) throw error
      throw new RealtimeBridgeError('AUDIO_WORKLET_UNAVAILABLE', 'fatal', '音频处理模块不可用')
    }
  }

  /** 暂停采集：立即停止帧派发并断开 worklet 节点，之后零帧产出。 */
  pause(): void {
    this.running = false
    this.stopTimer()
    this.pendingBytes = new Uint8Array(0)
    if (this.node) {
      this.node.port.onmessage = null
      this.node.port.close?.()
      try {
        this.node.disconnect()
      } catch {
        // 忽略重复断开
      }
      this.node = null
    }
    if (this.source) {
      try {
        this.source.disconnect()
      } catch {
        // 忽略重复断开
      }
      this.source = null
    }
  }

  /** 完全释放：音轨、AudioWorkletNode、AudioContext、定时器与监听器，幂等。 */
  async stop(): Promise<void> {
    this.requestToken += 1
    this.pause()
    await this.releaseResources()
  }

  private startTimer(): void {
    this.stopTimer()
    this.timer = setInterval(() => {
      void this.flushOneFrame()
    }, this.frameIntervalMs)
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  private handleWorkletMessage(data: unknown): void {
    if (!this.running || !data || typeof data !== 'object') return
    const pcm = (data as { pcm?: unknown }).pcm
    if (!(pcm instanceof ArrayBuffer)) return
    const incoming = new Uint8Array(pcm)
    if (incoming.length === 0) return

    const merged = new Uint8Array(this.pendingBytes.length + incoming.length)
    merged.set(this.pendingBytes, 0)
    merged.set(incoming, this.pendingBytes.length)
    const maxBytes = PCM_INPUT_FRAME_BYTES * this.maxBufferedFrames
    this.pendingBytes = merged.length > maxBytes ? merged.subarray(merged.length - maxBytes) : merged
  }

  /** 每个 20 ms 节拍最多派发 1 帧，超出缓冲直接丢弃，绝不批量突发。 */
  private async flushOneFrame(): Promise<void> {
    if (!this.running || this.sending || this.pendingBytes.length < PCM_INPUT_FRAME_BYTES) return
    const frame = this.pendingBytes.slice(0, PCM_INPUT_FRAME_BYTES)
    this.pendingBytes = this.pendingBytes.slice(PCM_INPUT_FRAME_BYTES)
    this.sending = true
    try {
      await this.options.onFrame(frame)
      this.capturedFrames += 1
    } catch (error) {
      this.options.onError?.(error instanceof Error ? error : new Error(String(error)))
    } finally {
      this.sending = false
    }
  }

  private async releaseResources(): Promise<void> {
    if (this.stream) {
      releaseTracks(this.stream)
      this.stream = null
    }
    const context = this.context
    this.context = null
    if (context) {
      await closeContext(context)
    }
  }
}

function releaseTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    try {
      track.stop()
    } catch {
      // 逐轨容错释放，不伪造成功
    }
  }
}

async function closeContext(context: AudioContextLike): Promise<void> {
  try {
    await context.close()
  } catch {
    // 忽略已关闭 AudioContext 的异常
  }
}

/**
 * 并行编排「麦克风采集 + 令牌获取 + WebSocket 建连」。
 * 任一环节失败或 signal 取消/离页：立即清理麦克风、AudioContext、Worklet、WebSocket 与监听器。
 */
export async function startCaptureAndBridge(options: {
  pipeline: AudioCapturePipeline
  client: RealtimeBridgeClient
  signal?: AbortSignal
}): Promise<RealtimeBridgeConnectResult> {
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  options.signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const [, result] = await Promise.all([
      options.pipeline.start(controller.signal),
      options.client.connect(controller.signal),
    ])
    return result
  } catch (error) {
    controller.abort()
    await options.pipeline.stop()
    options.client.close()
    throw error
  } finally {
    options.signal?.removeEventListener('abort', onAbort)
  }
}
