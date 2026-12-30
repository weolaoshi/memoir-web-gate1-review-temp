import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  buildWebSocketUrl,
  bytesToBase64,
  classifyCloseCode,
  parseServerMessage,
  RealtimeBridgeClient,
  RealtimeBridgeError,
  VOICE_REALTIME_PATH,
  type WebSocketLike,
} from '@/controllers/voice/realtimeBridgeClient'
import type {
  VoiceBridgeServerMessage,
  VoiceBridgeSessionTokenResponse,
} from '@/types/voice-bridge'

class FakeWebSocket implements WebSocketLike {
  readyState = 0
  readonly sent: string[] = []
  readonly listeners = new Map<string, Set<(event: any) => void>>()
  closeCalls: Array<{ code?: number; reason?: string }> = []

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
    if (this.readyState !== 1) throw new Error('socket not open')
    this.sent.push(data)
  }

  close(code?: number, reason?: string): void {
    this.closeCalls.push({ code, reason })
    if (this.readyState === 3) return
    this.readyState = 3
    this.emit('close', { code: code ?? 1000, reason: reason ?? '', wasClean: true })
  }

  emitOpen(): void {
    this.readyState = 1
    this.emit('open', {})
  }

  emitMessage(message: unknown): void {
    this.emit('message', { data: typeof message === 'string' ? message : JSON.stringify(message) })
  }

  emitClose(code: number, reason = ''): void {
    this.readyState = 3
    this.emit('close', { code, reason, wasClean: code === 1000 })
  }

  private emit(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }

  get listenerCount(): number {
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0)
  }
}

const tokenResponse: VoiceBridgeSessionTokenResponse = {
  sessionId: 'vs_test_binding_001',
  token: 'v1.payload.signature',
  expiresAt: '2026-12-30T14:00:00Z',
  maxUses: 1,
}

function makeClient(options: {
  socket?: FakeWebSocket
  fetchToken?: (signal?: AbortSignal) => Promise<VoiceBridgeSessionTokenResponse>
  onMessage?: (message: VoiceBridgeServerMessage) => void
  onClose?: (event: { code: number; reason: string; wasClean: boolean }) => void
  onError?: (error: RealtimeBridgeError) => void
  isSecureContext?: boolean
} = {}) {
  const sockets: FakeWebSocket[] = []
  const fetchToken = options.fetchToken ?? vi.fn().mockResolvedValue(tokenResponse)
  const client = new RealtimeBridgeClient({
    fetchToken,
    createWebSocket: (url) => {
      const socket = options.socket ?? new FakeWebSocket(url)
      sockets.push(socket)
      return socket
    },
    onMessage: options.onMessage,
    onClose: options.onClose,
    onError: options.onError,
    isSecureContext: options.isSecureContext,
    sessionStartTimeoutMs: 1000,
  })
  return { client, sockets, fetchToken }
}

function firstSent(socket: FakeWebSocket): Record<string, unknown> {
  return JSON.parse(socket.sent[0]) as Record<string, unknown>
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
}

async function connectWithCreated(
  client: RealtimeBridgeClient,
  socket: FakeWebSocket,
  upstreamSessionId = 'up_1',
): Promise<void> {
  const promise = client.connect()
  await flushMicrotasks()
  socket.emitOpen()
  await vi.waitFor(() => expect(socket.sent.length).toBe(1))
  socket.emitMessage({ type: 'session.created', sessionId: upstreamSessionId })
  await promise
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('realtime bridge client: url / base64 / parser', () => {
  it('builds wss for https and ws for http, including absolute API base urls', () => {
    expect(buildWebSocketUrl({ protocol: 'https:', host: 'example.com:8443' }, '')).toBe(
      `wss://example.com:8443${VOICE_REALTIME_PATH}`,
    )
    expect(buildWebSocketUrl({ protocol: 'http:', host: '127.0.0.1:5173' }, '')).toBe(
      `ws://127.0.0.1:5173${VOICE_REALTIME_PATH}`,
    )
    expect(buildWebSocketUrl({ protocol: 'http:', host: '127.0.0.1:5173' }, 'https://api.example.com/api')).toBe(
      'wss://api.example.com/api/v1/voice/realtime',
    )
  })

  it('encodes bytes to base64 without Node Buffer', () => {
    expect(bytesToBase64(new Uint8Array([0, 1, 2, 255]))).toBe('AAEC/w==')
  })

  it('parses all 12 downstream message types and rejects malformed frames', () => {
    const frames: VoiceBridgeServerMessage[] = [
      { type: 'session.created', sessionId: 'up_1' },
      { type: 'transcript.started', itemId: 'item_1' },
      { type: 'transcript.delta', delta: '你好', itemId: 'item_1' },
      { type: 'transcript.completed', text: '你好呀', itemId: 'item_1' },
      { type: 'assistant.text.delta', delta: '我' },
      { type: 'assistant.text.done', text: '我很好' },
      { type: 'assistant.audio.started' },
      { type: 'assistant.audio.delta', pcmBase64: 'AAEC' },
      { type: 'assistant.audio.done' },
      { type: 'response.canceled' },
      { type: 'session.closed' },
      { type: 'error', code: 'VOICE_SESSION_IDLE_TIMEOUT', message: 'idle', category: 'recoverable' },
    ]
    for (const frame of frames) {
      expect(parseServerMessage(JSON.stringify(frame))).toEqual(frame)
    }
    expect(parseServerMessage('not json')).toBeNull()
    expect(parseServerMessage('{"type":"unknown"}')).toBeNull()
    expect(parseServerMessage('{"type":"session.created"}')).toBeNull()
    expect(parseServerMessage('{"type":"error","code":"X","message":"m","category":"bogus"}')).toBeNull()
  })

  it('classifies close codes into fatal vs recoverable', () => {
    expect(classifyCloseCode(4401).category).toBe('fatal')
    expect(classifyCloseCode(1008).category).toBe('fatal')
    expect(classifyCloseCode(4429).code).toBe('VOICE_RATE_LIMITED')
    expect(classifyCloseCode(1006).category).toBe('recoverable')
  })
})

describe('realtime bridge client: session handshake and message flow', () => {
  it('fetches token, sends session.start first, and separates bridgeSessionId from upstreamSessionId', async () => {
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const { client } = makeClient({ socket })
    const promise = client.connect()
    await flushMicrotasks()
    socket.emitOpen()

    await vi.waitFor(() => expect(socket.sent.length).toBe(1))
    expect(socket.readyState).toBe(1)
    const start = firstSent(socket)
    expect(start.type).toBe('session.start')
    expect(start.token).toBe('v1.payload.signature')
    expect(start.sessionId).toBe('vs_test_binding_001')
    expect(typeof start.requestId).toBe('string')

    socket.emitMessage({ type: 'session.created', sessionId: 'upstream_doubao_987' })
    const result = await promise
    expect(result).toEqual({ bridgeSessionId: 'vs_test_binding_001', upstreamSessionId: 'upstream_doubao_987' })
    expect(client.bridgeSessionId).toBe('vs_test_binding_001')
    expect(client.upstreamSessionId).toBe('upstream_doubao_987')
    expect(client.isConnected).toBe(true)
    client.close()
  })

  it('delivers all 12 downstream messages after connection', async () => {
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const received: VoiceBridgeServerMessage[] = []
    const { client } = makeClient({ socket, onMessage: (message) => received.push(message) })
    await connectWithCreated(client, socket, 'up_1')
    socket.emitMessage({ type: 'transcript.started' })
    socket.emitMessage({ type: 'transcript.delta', delta: 'a' })
    socket.emitMessage({ type: 'transcript.completed', text: 'abc' })
    socket.emitMessage({ type: 'assistant.text.delta', delta: 'b' })
    socket.emitMessage({ type: 'assistant.text.done', text: 'bcd' })
    socket.emitMessage({ type: 'assistant.audio.started' })
    socket.emitMessage({ type: 'assistant.audio.delta', pcmBase64: 'AAEC' })
    socket.emitMessage({ type: 'assistant.audio.done' })
    socket.emitMessage({ type: 'response.canceled' })
    socket.emitMessage({ type: 'session.closed' })
    socket.emitMessage({ type: 'error', code: 'VOICE_UPSTREAM_DISCONNECTED', message: 'lost', category: 'reconnect' })
    expect(received.map((m) => m.type)).toEqual([
      'session.created',
      'transcript.started',
      'transcript.delta',
      'transcript.completed',
      'assistant.text.delta',
      'assistant.text.done',
      'assistant.audio.started',
      'assistant.audio.delta',
      'assistant.audio.done',
      'response.canceled',
      'session.closed',
      'error',
    ])
    client.close()
  })

  it('sends 6 upstream message types with 640B audio frame validation', async () => {
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const { client } = makeClient({ socket })
    await connectWithCreated(client, socket, 'up_1')
    expect(() => client.sendAudioFrame(new Uint8Array(641))).toThrowError(RealtimeBridgeError)
    expect(() => client.sendAudioFrame(new Uint8Array(0))).toThrowError(RealtimeBridgeError)
    const frame = new Uint8Array(640).fill(7)
    client.sendAudioFrame(frame)
    client.sendResponseCancel()
    client.sendPause()
    client.sendResume()
    client.sendEnd()
    const messages = socket.sent.slice(1).map((raw) => JSON.parse(raw) as Record<string, unknown>)
    expect(messages.map((m) => m.type)).toEqual([
      'audio.append',
      'response.cancel',
      'session.pause',
      'session.resume',
      'session.end',
    ])
    expect(messages[0].pcmBase64).toBe(bytesToBase64(frame))
    client.close()
  })

  it('treats idle timeout error + close as terminal without session.closed', async () => {
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const received: VoiceBridgeServerMessage[] = []
    const errors: RealtimeBridgeError[] = []
    const { client } = makeClient({ socket, onMessage: (m) => received.push(m), onError: (e) => errors.push(e) })
    await connectWithCreated(client, socket, 'up_1')
    socket.emitMessage({ type: 'error', code: 'VOICE_SESSION_IDLE_TIMEOUT', message: 'idle', category: 'recoverable' })
    socket.emitClose(1000)
    expect(received.some((m) => m.type === 'error' && m.code === 'VOICE_SESSION_IDLE_TIMEOUT')).toBe(true)
    expect(received.some((m) => m.type === 'session.closed')).toBe(false)
    expect(errors[0]?.code).toBe('VOICE_SESSION_IDLE_TIMEOUT')
    expect(errors[0]?.category).toBe('recoverable')
    expect(client.isConnected).toBe(false)
    client.close()
  })

  it('closes idempotently and removes all listeners', async () => {
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const { client } = makeClient({ socket })
    await connectWithCreated(client, socket, 'up_1')
    client.close()
    client.close()
    expect(socket.closeCalls).toHaveLength(1)
    expect(socket.listenerCount).toBe(0)
  })
})

describe('realtime bridge client: failure cleanup', () => {
  it('rejects insecure context before requesting token', async () => {
    const fetchToken = vi.fn()
    const { client } = makeClient({ fetchToken, isSecureContext: false })
    await expect(client.connect()).rejects.toMatchObject({ code: 'INSECURE_CONTEXT', category: 'fatal' })
    expect(fetchToken).not.toHaveBeenCalled()
  })

  it('does not create WebSocket when token fetch fails (403/429)', async () => {
    const fetchToken = vi.fn().mockRejectedValue(new Error('origin denied'))
    const { client, sockets } = makeClient({ fetchToken })
    await expect(client.connect()).rejects.toBeInstanceOf(RealtimeBridgeError)
    expect(sockets).toHaveLength(0)
    client.close()
  })

  it('rejects and detaches listeners when server closes before session.created', async () => {
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const { client } = makeClient({ socket })
    const promise = client.connect()
    await flushMicrotasks()
    socket.emitOpen()
    await vi.waitFor(() => expect(socket.sent.length).toBe(1))
    socket.emitClose(4401)
    await expect(promise).rejects.toMatchObject({ code: 'VOICE_WS_CLOSE_4401', category: 'fatal' })
    expect(socket.listenerCount).toBe(0)
    expect(client.isConnected).toBe(false)
  })

  it('rejects on session.start authorization error without waiting for session.closed', async () => {
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const { client } = makeClient({ socket })
    const promise = client.connect()
    await flushMicrotasks()
    socket.emitOpen()
    await vi.waitFor(() => expect(socket.sent.length).toBe(1))
    socket.emitMessage({
      type: 'error',
      code: 'VOICE_SESSION_UNAUTHORIZED',
      message: 'invalid token',
      category: 'fatal',
    })
    await expect(promise).rejects.toMatchObject({
      code: 'VOICE_SESSION_UNAUTHORIZED',
      category: 'fatal',
    })
    expect(socket.listenerCount).toBe(0)
    expect(socket.closeCalls.length).toBe(1)
  })

  it('aborts pending connect and removes listeners without leaking WebSocket', async () => {
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const { client } = makeClient({ socket })
    const controller = new AbortController()
    const promise = client.connect(controller.signal)
    await flushMicrotasks()
    socket.emitOpen()
    await vi.waitFor(() => expect(socket.sent.length).toBe(1))
    controller.abort()
    await expect(promise).rejects.toMatchObject({ code: 'VOICE_CONNECT_ABORTED' })
    expect(socket.listenerCount).toBe(0)
    expect(socket.closeCalls.length).toBe(1)
  })
})

describe('gate-1 shared protocol contract fixture (frontend side)', () => {
  const fixturePath = resolve(process.cwd(), 'tests/fixtures/bridge-gate1-contract.json')
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf-8')) as {
    upstream: Record<string, unknown>[]
    downstream: VoiceBridgeServerMessage[]
  }

  it('parses all 12 downstream messages in the shared backend contract fixture', () => {
    expect(fixture.downstream).toHaveLength(12)
    for (const expected of fixture.downstream) {
      expect(parseServerMessage(JSON.stringify(expected))).toEqual(expected)
    }
  })

  it('produces the 6 upstream messages in the shared backend contract fixture', async () => {
    const socket = new FakeWebSocket('ws://localhost/api/v1/voice/realtime')
    const { client } = makeClient({
      socket,
      fetchToken: vi.fn().mockResolvedValue({
        ...tokenResponse,
        sessionId: fixture.upstream[0].sessionId,
        token: fixture.upstream[0].token,
      }),
    })
    const promise = client.connect()
    await flushMicrotasks()
    socket.emitOpen()
    await vi.waitFor(() => expect(socket.sent.length).toBe(1))
    const sentStart = JSON.parse(socket.sent[0]) as Record<string, unknown>
    expect(typeof sentStart.requestId).toBe('string')
    expect({ ...sentStart, requestId: fixture.upstream[0].requestId }).toEqual(fixture.upstream[0])
    socket.emitMessage({ type: 'session.created', sessionId: 'upstream_doubao_987' })
    await promise

    const audioBase64 = fixture.upstream[1].pcmBase64 as string
    const frame = new Uint8Array(640)
    const binary = atob(audioBase64)
    for (let i = 0; i < binary.length; i += 1) frame[i] = binary.charCodeAt(i)
    client.sendAudioFrame(frame)
    client.sendResponseCancel()
    client.sendPause()
    client.sendResume()
    client.sendEnd()
    expect(socket.sent.slice(1).map((raw) => JSON.parse(raw))).toEqual(fixture.upstream.slice(1))
    client.close()
  })
})
