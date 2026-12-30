import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  AudioCapturePipeline,
  startCaptureAndBridge,
} from '@/controllers/voice/audioCapturePipeline'
import {
  createPcmWorkletProcessorClass,
  downmixToMono,
  PCM_INPUT_FRAME_BYTES,
  PCM_WORKLET_PROCESSOR_NAME,
  PcmResampler,
  registerPcmWorkletProcessor,
  type WorkletGlobalScopeLike,
  type WorkletProcessorBase,
} from '@/controllers/voice/pcm-processor.worklet'
import { RealtimeBridgeClient, type WebSocketLike } from '@/controllers/voice/realtimeBridgeClient'
import type { VoiceBridgeSessionTokenResponse } from '@/types/voice-bridge'

class FakeTrack {
  stop = vi.fn()
}

class FakeStream {
  readonly tracks: FakeTrack[]
  constructor(count = 1) {
    this.tracks = Array.from({ length: count }, () => new FakeTrack())
  }
  getTracks(): FakeTrack[] {
    return this.tracks
  }
}

interface FakeWorkletNode {
  port: { onmessage: ((event: MessageEvent) => void) | null; close: ReturnType<typeof vi.fn> }
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}

class FakeAudioContext {
  audioWorklet = { addModule: vi.fn().mockResolvedValue(undefined) }
  createMediaStreamSource = vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() })
  createAudioWorkletNode = vi.fn().mockReturnValue({
    port: { onmessage: null, close: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  } satisfies FakeWorkletNode)
  close = vi.fn().mockResolvedValue(undefined)
}

class FakeWebSocket implements WebSocketLike {
  readyState = 0
  sent: string[] = []
  listeners = new Map<string, Set<(event: any) => void>>()
  closeCalls: number[] = []

  constructor(readonly url: string) {}
  addEventListener(type: 'open' | 'message' | 'error' | 'close', listener: (event: any) => void): void {
    const set = this.listeners.get(type) ?? new Set()
    set.add(listener)
    this.listeners.set(type, set)
  }
  removeEventListener(type: 'open' | 'message' | 'error' | 'close', listener: (event: any) => void): void {
    this.listeners.get(type)?.delete(listener)
  }
  send(data: string): void {
    this.sent.push(data)
  }
  close(code?: number): void {
    this.closeCalls.push(code ?? 1000)
    this.readyState = 3
    this.emit('close', { code: code ?? 1000, reason: '', wasClean: true })
  }
  emitOpen(): void {
    this.readyState = 1
    this.emit('open', {})
  }
  emitMessage(msg: unknown): void {
    this.emit('message', { data: JSON.stringify(msg) })
  }
  emitClose(code: number): void {
    this.readyState = 3
    this.emit('close', { code, reason: '', wasClean: code === 1000 })
  }
  private emit(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
  get listenerCount(): number {
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0)
  }
}

const tokenResponse: VoiceBridgeSessionTokenResponse = {
  sessionId: 'vs_gate1_binding',
  token: 'v1.payload.sig',
  expiresAt: '2026-12-30T14:00:00Z',
  maxUses: 1,
}

function makePipeline(options: {
  stream?: FakeStream
  context?: FakeAudioContext
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>
  onFrame?: (pcm: Uint8Array) => void | Promise<void>
  onError?: (error: Error) => void
} = {}) {
  const stream = options.stream ?? new FakeStream()
  const context = options.context ?? new FakeAudioContext()
  const getUserMedia = options.getUserMedia ?? vi.fn().mockResolvedValue(stream)
  const onFrame = options.onFrame ?? vi.fn()
  const pipeline = new AudioCapturePipeline({
    getUserMedia: getUserMedia as unknown as (constraints: MediaStreamConstraints) => Promise<MediaStream>,
    createAudioContext: () => context as unknown as AudioContext,
    workletModuleUrl: '/fake/pcm-processor.worklet.js',
    onFrame,
    onError: options.onError,
  })
  return { pipeline, stream, context, getUserMedia, onFrame }
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
}

function makeNode(context: FakeAudioContext): FakeWorkletNode {
  return context.createAudioWorkletNode.mock.results[0]?.value as FakeWorkletNode
}

function feedWorkletFrame(context: FakeAudioContext, byte = 1): void {
  const node = makeNode(context)
  const pcm = new Uint8Array(PCM_INPUT_FRAME_BYTES).fill(byte)
  node.port.onmessage?.({ data: { pcm: pcm.buffer } } as MessageEvent)
}

function makeBridge(options: {
  tokens?: (signal?: AbortSignal) => Promise<VoiceBridgeSessionTokenResponse>
  createWebSocket?: (url: string) => WebSocketLike
} = {}) {
  const sockets: FakeWebSocket[] = []
  const fetchToken = options.tokens ?? vi.fn().mockResolvedValue(tokenResponse)
  const client = new RealtimeBridgeClient({
    fetchToken,
    createWebSocket: (url) => {
      const socket = options.createWebSocket ? options.createWebSocket(url) : new FakeWebSocket(url)
      sockets.push(socket as FakeWebSocket)
      return socket
    },
    sessionStartTimeoutMs: 1000,
  })
  return { client, sockets, fetchToken }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('PCM resampler and worklet processor', () => {
  it('downmixes stereo and resamples 48kHz to 16kHz with continuous phase', () => {
    const stereo = [new Float32Array([1, 1]), new Float32Array([0, 0])]
    expect(Array.from(downmixToMono(stereo))).toEqual([0.5, 0.5])

    const single = new PcmResampler(48000, 16000)
    const blockwise = new PcmResampler(48000, 16000)
    const signal = Float32Array.from({ length: 960 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000))
    const expected = single.pushMono(signal)
    const actual = new Float32Array([
      ...blockwise.pushMono(signal.subarray(0, 128)),
      ...blockwise.pushMono(signal.subarray(128, 384)),
      ...blockwise.pushMono(signal.subarray(384, 960)),
    ])
    expect(expected.length).toBe(320)
    expect(actual.length).toBe(expected.length)
    for (let i = 0; i < expected.length; i += 1) {
      expect(Math.abs(actual[i] - expected[i])).toBeLessThan(1e-6)
    }
  })

  it('encodes int16 little-endian correctly', () => {
    const bytes = PcmResampler.encodeInt16LE(new Float32Array([1, -1, 0, 0.5]))
    const view = new DataView(bytes.buffer)
    expect(bytes.length).toBe(8)
    expect(view.getInt16(0, true)).toBe(32767)
    expect(view.getInt16(2, true)).toBe(-32768)
    expect(view.getInt16(4, true)).toBe(0)
    expect(view.getInt16(6, true)).toBe(16384)
  })

  it('registers worklet processor that posts 640B int16 frames with transfer list', () => {
    const posted: Array<{ message: any; transfer: Transferable[] }> = []
    class FakeBaseProcessor {
      port = {
        postMessage: (message: unknown, transfer?: Transferable[]) => {
          posted.push({ message, transfer: transfer ?? [] })
        },
        onmessage: null,
        close: () => {},
      }
      process(_inputs: Float32Array[][]): boolean {
        return true
      }
    }
    const registered: Array<{ name: string; ctor: new (options?: unknown) => WorkletProcessorBase }> = []
    const scope: WorkletGlobalScopeLike = {
      sampleRate: 48000,
      AudioWorkletProcessor: FakeBaseProcessor as unknown as WorkletGlobalScopeLike['AudioWorkletProcessor'],
      registerProcessor: (name, ctor) => {
        registered.push({ name, ctor })
      },
    }
    registerPcmWorkletProcessor(scope)
    expect(registered[0]?.name).toBe(PCM_WORKLET_PROCESSOR_NAME)

    const processor = new registered[0].ctor({ processorOptions: { targetSampleRate: 16000 } })
    const block = new Float32Array(128).fill(1)
    for (let i = 0; i < 9; i += 1) processor.process([[block]])
    expect(posted.length).toBe(1)
    expect(posted[0].message.type).toBe('pcm')
    expect(posted[0].message.pcm.byteLength).toBe(PCM_INPUT_FRAME_BYTES)
    expect(posted[0].transfer).toHaveLength(1)
    const view = new DataView(posted[0].message.pcm)
    expect(view.getInt16(0, true)).toBe(32767)
    expect(() => createPcmWorkletProcessorClass({ ...scope, sampleRate: undefined })).toThrow()
  })
})

describe('AudioCapturePipeline: pacing and resource release', () => {
  it('emits at most one 640B frame per 20ms tick and never bursts backlog', async () => {
    vi.useFakeTimers()
    const { pipeline, stream, context, onFrame } = makePipeline()
    await pipeline.start()
    expect(context.audioWorklet.addModule).toHaveBeenCalledWith('/fake/pcm-processor.worklet.js')
    expect(context.createAudioWorkletNode).toHaveBeenCalledWith(
      PCM_WORKLET_PROCESSOR_NAME,
      expect.objectContaining({ numberOfOutputs: 0 }),
    )
    expect(makeNode(context).port.onmessage).not.toBeNull()

    feedWorkletFrame(context, 1)
    feedWorkletFrame(context, 2)
    feedWorkletFrame(context, 3)
    await vi.advanceTimersByTimeAsync(20)
    expect(onFrame).toHaveBeenCalledTimes(1)
    expect((onFrame as ReturnType<typeof vi.fn>).mock.calls[0][0]).toHaveLength(PCM_INPUT_FRAME_BYTES)
    await vi.advanceTimersByTimeAsync(20)
    expect(onFrame).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(20)
    expect(onFrame).toHaveBeenCalledTimes(3)

    await pipeline.stop()
    await vi.advanceTimersByTimeAsync(100)
    expect(onFrame).toHaveBeenCalledTimes(3)
    expect(stream.tracks.every((track) => track.stop.mock.calls.length === 1)).toBe(true)
    expect(context.close).toHaveBeenCalledTimes(1)
    expect(makeNode(context).port.close).toHaveBeenCalledTimes(1)
    await pipeline.stop()
    expect(context.close).toHaveBeenCalledTimes(1)
  })

  it('stops frame emission immediately on pause()', async () => {
    vi.useFakeTimers()
    const { pipeline, context, onFrame } = makePipeline()
    await pipeline.start()
    feedWorkletFrame(context)
    pipeline.pause()
    await vi.advanceTimersByTimeAsync(60)
    expect(onFrame).not.toHaveBeenCalled()
    await pipeline.stop()
  })

  it('rejects insecure context without calling getUserMedia', async () => {
    const { pipeline, getUserMedia } = makePipeline()
    vi.stubGlobal('isSecureContext', false)
    await expect(pipeline.start()).rejects.toMatchObject({ code: 'INSECURE_CONTEXT', category: 'fatal' })
    expect(getUserMedia).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('releases tracks and AudioContext when AudioWorklet.loadModule fails', async () => {
    const context = new FakeAudioContext()
    context.audioWorklet.addModule.mockRejectedValue(new Error('worklet unavailable'))
    const { pipeline, stream } = makePipeline({ context })
    await expect(pipeline.start()).rejects.toMatchObject({ code: 'AUDIO_WORKLET_UNAVAILABLE' })
    expect(stream.tracks.every((track) => track.stop.mock.calls.length === 1)).toBe(true)
    expect(context.close).toHaveBeenCalledTimes(1)
  })
})

describe('startCaptureAndBridge: parallel async failure cleanup', () => {
  it('releases microphone track when mic succeeds but token fetch fails', async () => {
    const { pipeline, stream, context } = makePipeline()
    const { client, sockets } = makeBridge({
      tokens: vi.fn().mockRejectedValue(new Error('token 403')),
    })
    await expect(startCaptureAndBridge({ pipeline, client })).rejects.toBeInstanceOf(Error)
    expect(stream.tracks.every((t) => t.stop.mock.calls.length === 1)).toBe(true)
    expect(sockets).toHaveLength(0)
    expect(context.close).toHaveBeenCalled()
    client.close()
  })

  it('releases microphone track and closes socket when token succeeds but WS fails', async () => {
    const { pipeline, stream, context } = makePipeline()
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const { client } = makeBridge({
      createWebSocket: () => socket,
    })
    const promise = startCaptureAndBridge({ pipeline, client })
    await flushMicrotasks()
    socket.emitOpen()
    await vi.waitFor(() => expect(socket.sent.length).toBe(1))
    socket.emitClose(1013)
    await expect(promise).rejects.toMatchObject({ code: 'VOICE_CONNECTION_LIMIT' })
    expect(stream.tracks.every((t) => t.stop.mock.calls.length === 1)).toBe(true)
    expect(context.close).toHaveBeenCalledTimes(1)
    expect(socket.listenerCount).toBe(0)
    expect(socket.readyState).toBe(3)
  })

  it('releases all resources when WS opens but session.start is rejected', async () => {
    const { pipeline, stream, context } = makePipeline()
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const { client } = makeBridge({ createWebSocket: () => socket })
    const promise = startCaptureAndBridge({ pipeline, client })
    await flushMicrotasks()
    socket.emitOpen()
    await vi.waitFor(() => expect(socket.sent.length).toBe(1))
    socket.emitMessage({ type: 'error', code: 'VOICE_SESSION_UNAUTHORIZED', message: 'reject', category: 'fatal' })
    await expect(promise).rejects.toMatchObject({ code: 'VOICE_SESSION_UNAUTHORIZED', category: 'fatal' })
    expect(stream.tracks.every((t) => t.stop.mock.calls.length === 1)).toBe(true)
    expect(context.close).toHaveBeenCalledTimes(1)
    expect(socket.listenerCount).toBe(0)
    expect(socket.closeCalls.length).toBe(1)
  })

  it('releases late-arriving microphone stream when user cancels or leaves during async authorization', async () => {
    const stream = new FakeStream()
    const context = new FakeAudioContext()
    let resolveMic!: (stream: MediaStream) => void
    const getUserMedia = vi.fn().mockImplementation(
      () => new Promise<MediaStream>((resolve) => { resolveMic = resolve }),
    )
    const { pipeline } = makePipeline({ stream, context, getUserMedia })
    const { client, sockets } = makeBridge()
    const controller = new AbortController()
    const promise = startCaptureAndBridge({ pipeline, client, signal: controller.signal })
    await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalled())
    controller.abort()
    resolveMic(stream as unknown as MediaStream)
    await expect(promise).rejects.toBeDefined()
    expect(stream.tracks.every((t) => t.stop.mock.calls.length === 1)).toBe(true)
    expect(context.audioWorklet.addModule).not.toHaveBeenCalled()
    expect(context.close).not.toHaveBeenCalled()
    expect(sockets.every((socket) => socket.listenerCount === 0 && socket.closeCalls.length >= 1)).toBe(true)
    client.close()
  })
})
