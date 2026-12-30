/**
 * 浏览器 ↔ 后端实时语音桥接客户端（T3-BATCH-03 交付门一）。
 *
 * 职责边界：
 * - 只连接本工程后端（`/api/v1/voice/realtime`），不持有任何豆包密钥；
 * - 先 `POST /api/v1/voice/session-token` 获取短期一次性令牌，再以首条 `session.start` 完成授权；
 * - 严格区分两类 sessionId：`bridgeSessionId`（`vs_` 令牌绑定会话 ID）与
 *   `upstreamSessionId`（`session.created.sessionId`，豆包上游会话 ID）；
 * - 上行 6 类消息、下行 12 类消息解析基础；音频每帧解码后 ≤640 B；
 * - 空闲超时以 `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` + WebSocket close 为准，
 *   不依赖 `session.closed`；不自动重连、不伪造关闭确认。
 *
 * 本客户端不调用状态机、不直接驱动 UI，也不实现门二/门三功能。
 */
import { ApiError, apiPost } from '@/api/http'
import type {
  VoiceBridgeClientMessage,
  VoiceBridgeErrorCategory,
  VoiceBridgeServerMessage,
  VoiceBridgeSessionTokenResponse,
} from '@/types/voice-bridge'

export const VOICE_SESSION_TOKEN_PATH = '/api/v1/voice/session-token'
export const VOICE_REALTIME_PATH = '/api/v1/voice/realtime'
export const VOICE_AUDIO_MAX_FRAME_BYTES = 640
export const VOICE_IDLE_TIMEOUT_CODE = 'VOICE_SESSION_IDLE_TIMEOUT'

export interface WebSocketLike {
  readonly readyState: number
  send(data: string): void
  close(code?: number, reason?: string): void
  addEventListener(type: 'open' | 'message' | 'error' | 'close', listener: (event: any) => void): void
  removeEventListener(type: 'open' | 'message' | 'error' | 'close', listener: (event: any) => void): void
}

export interface RealtimeBridgeCloseEvent {
  readonly code: number
  readonly reason: string
  readonly wasClean: boolean
}

export class RealtimeBridgeError extends Error {
  readonly code: string
  readonly category: VoiceBridgeErrorCategory

  constructor(code: string, category: VoiceBridgeErrorCategory, message: string) {
    super(message)
    this.name = 'RealtimeBridgeError'
    this.code = code
    this.category = category
  }
}

export interface RealtimeBridgeClientOptions {
  readonly fetchToken?: (signal?: AbortSignal) => Promise<VoiceBridgeSessionTokenResponse>
  readonly createWebSocket?: (url: string) => WebSocketLike
  readonly resolveWebSocketUrl?: (location?: Pick<Location, 'protocol' | 'host'>) => string
  readonly isSecureContext?: boolean
  readonly sessionStartTimeoutMs?: number
  readonly onMessage?: (message: VoiceBridgeServerMessage) => void
  readonly onClose?: (event: RealtimeBridgeCloseEvent) => void
  readonly onError?: (error: RealtimeBridgeError) => void
}

export interface RealtimeBridgeConnectResult {
  readonly bridgeSessionId: string
  readonly upstreamSessionId: string
}

const WS_OPEN = 1
const WS_CLOSING = 2
const WS_CLOSED = 3

const SERVER_MESSAGE_TYPES = new Set([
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

const ERROR_CATEGORIES = new Set<VoiceBridgeErrorCategory>(['recoverable', 'reconnect', 'fatal'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

/** 字节数组 → Base64（不依赖 Node Buffer，浏览器与 jsdom 均可用）。 */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

/** 根据页面协议与可选 VITE_API_BASE_URL 构造后端 WebSocket 地址（HTTPS 必须 wss://）。 */
export function buildWebSocketUrl(
  location: Pick<Location, 'protocol' | 'host'> | undefined = typeof window === 'undefined' ? undefined : window.location,
  apiBaseUrl: string = import.meta.env.VITE_API_BASE_URL ?? '',
): string {
  const base = apiBaseUrl.replace(/\/+$/, '')
  if (/^https?:\/\//i.test(base)) {
    const wsBase = base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:')
    return wsBase.endsWith('/api') ? `${wsBase}/v1/voice/realtime` : `${wsBase}${VOICE_REALTIME_PATH}`
  }
  const protocol = location?.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = location?.host ?? '127.0.0.1:5173'
  return `${protocol}//${host}${VOICE_REALTIME_PATH}`
}

/** WebSocket 关闭码 → 归一化错误（fatal 不重试；其余按可恢复处理）。 */
export function classifyCloseCode(code: number): RealtimeBridgeError {
  if (code === 1000) {
    return new RealtimeBridgeError('VOICE_CLOSED_UNEXPECTEDLY', 'recoverable', '语音连接已关闭')
  }
  if (code === 1008 || code === 1009 || code === 4401 || code === 4000) {
    return new RealtimeBridgeError(`VOICE_WS_CLOSE_${code}`, 'fatal', '语音连接被拒绝')
  }
  if (code === 4429) {
    return new RealtimeBridgeError('VOICE_RATE_LIMITED', 'recoverable', '语音消息过于频繁')
  }
  if (code === 1013) {
    return new RealtimeBridgeError('VOICE_CONNECTION_LIMIT', 'recoverable', '当前语音连接已满')
  }
  return new RealtimeBridgeError(`VOICE_WS_CLOSE_${code}`, 'recoverable', '语音连接已中断')
}

/** 解析后端下行 JSON 消息；未知类型或不合规字段返回 null，不抛异常中断连接。 */
export function parseServerMessage(raw: string): VoiceBridgeServerMessage | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(parsed) || typeof parsed.type !== 'string' || !SERVER_MESSAGE_TYPES.has(parsed.type)) {
    return null
  }
  const type = parsed.type
  switch (type) {
    case 'session.created':
      return nonEmptyString(parsed.sessionId) ? { type, sessionId: parsed.sessionId } : null
    case 'transcript.started':
      return { type, ...(nonEmptyString(parsed.itemId) ? { itemId: parsed.itemId } : {}) }
    case 'transcript.delta':
      return typeof parsed.delta === 'string'
        ? { type, delta: parsed.delta, ...(nonEmptyString(parsed.itemId) ? { itemId: parsed.itemId } : {}) }
        : null
    case 'transcript.completed':
      return typeof parsed.text === 'string'
        ? { type, text: parsed.text, ...(nonEmptyString(parsed.itemId) ? { itemId: parsed.itemId } : {}) }
        : null
    case 'assistant.text.delta':
      return typeof parsed.delta === 'string' ? { type, delta: parsed.delta } : null
    case 'assistant.text.done':
      return typeof parsed.text === 'string' ? { type, text: parsed.text } : null
    case 'assistant.audio.started':
      return { type }
    case 'assistant.audio.delta':
      return typeof parsed.pcmBase64 === 'string' ? { type, pcmBase64: parsed.pcmBase64 } : null
    case 'assistant.audio.done':
      return { type }
    case 'response.canceled':
      return { type }
    case 'session.closed':
      return { type }
    case 'error':
      return nonEmptyString(parsed.code) &&
        typeof parsed.message === 'string' &&
        ERROR_CATEGORIES.has(parsed.category as VoiceBridgeErrorCategory)
        ? {
            type,
            code: parsed.code,
            message: parsed.message,
            category: parsed.category as VoiceBridgeErrorCategory,
          }
        : null
    default:
      return null
  }
}

function createRequestId(): string {
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export class RealtimeBridgeClient {
  private readonly options: RealtimeBridgeClientOptions
  private readonly sessionStartTimeoutMs: number
  private ws: WebSocketLike | null = null
  private token: string | null = null
  private closed = false
  private connected = false
  private bridgeSessionIdValue: string | null = null
  private upstreamSessionIdValue: string | null = null
  private sessionStartTimer: ReturnType<typeof setTimeout> | null = null
  private pendingAbort: (() => void) | null = null
  private listeners: Array<{ type: 'open' | 'message' | 'error' | 'close'; handler: (event: any) => void }> = []

  constructor(options: RealtimeBridgeClientOptions = {}) {
    this.options = options
    this.sessionStartTimeoutMs = options.sessionStartTimeoutMs ?? 5000
  }

  get bridgeSessionId(): string | null {
    return this.bridgeSessionIdValue
  }

  get upstreamSessionId(): string | null {
    return this.upstreamSessionIdValue
  }

  get isConnected(): boolean {
    return this.connected && this.ws?.readyState === WS_OPEN
  }

  /**
   * 获取短期令牌 → 建立 WebSocket → 发送首条 session.start → 等待 session.created。
   * `signal` 可在任一异步阶段取消（如用户取消授权或离开页面），并保证清理全部资源。
   */
  async connect(signal?: AbortSignal): Promise<RealtimeBridgeConnectResult> {
    if (this.closed) {
      throw new RealtimeBridgeError('VOICE_CLIENT_CLOSED', 'fatal', '语音客户端已关闭')
    }
    if (signal?.aborted) {
      throw new RealtimeBridgeError('VOICE_CONNECT_ABORTED', 'recoverable', '语音连接已取消')
    }
    const secure = this.options.isSecureContext ?? (typeof globalThis.isSecureContext === 'boolean' ? globalThis.isSecureContext : true)
    if (!secure) {
      throw new RealtimeBridgeError('INSECURE_CONTEXT', 'fatal', '当前页面不支持安全语音连接')
    }

    let tokenResponse: VoiceBridgeSessionTokenResponse
    try {
      tokenResponse = this.options.fetchToken
        ? await this.options.fetchToken(signal)
        : await apiPost<VoiceBridgeSessionTokenResponse>(VOICE_SESSION_TOKEN_PATH, {}, signal)
    } catch (error) {
      if (signal?.aborted) {
        throw new RealtimeBridgeError('VOICE_CONNECT_ABORTED', 'recoverable', '语音连接已取消')
      }
      if (error instanceof RealtimeBridgeError) throw error
      const status = error instanceof ApiError ? error.status : 0
      throw new RealtimeBridgeError(
        status === 403 ? 'VOICE_ORIGIN_DENIED' : status === 429 ? 'VOICE_TOKEN_RATE_LIMITED' : 'VOICE_TOKEN_FETCH_FAILED',
        status === 403 ? 'fatal' : 'recoverable',
        '暂时无法获取语音会话',
      )
    }

    if (signal?.aborted || this.closed) {
      throw new RealtimeBridgeError('VOICE_CONNECT_ABORTED', 'recoverable', '语音连接已取消')
    }
    if (!nonEmptyString(tokenResponse.sessionId) || !nonEmptyString(tokenResponse.token)) {
      throw new RealtimeBridgeError('VOICE_TOKEN_INVALID', 'fatal', '语音会话凭证无效')
    }

    this.bridgeSessionIdValue = tokenResponse.sessionId
    this.token = tokenResponse.token
    const url = this.options.resolveWebSocketUrl
      ? this.options.resolveWebSocketUrl(typeof window === 'undefined' ? undefined : window.location)
      : buildWebSocketUrl()

    return await new Promise<RealtimeBridgeConnectResult>((resolve, reject) => {
      let settled = false
      const cleanup = () => {
        this.sessionStartTimer && clearTimeout(this.sessionStartTimer)
        this.sessionStartTimer = null
        this.pendingAbort = null
        signal?.removeEventListener('abort', onAbort)
      }
      const fail = (error: RealtimeBridgeError) => {
        if (settled) return
        settled = true
        cleanup()
        this.detachAndCloseSocket()
        this.token = null
        this.options.onError?.(error)
        reject(error)
      }
      const onAbort = () => fail(new RealtimeBridgeError('VOICE_CONNECT_ABORTED', 'recoverable', '语音连接已取消'))
      this.pendingAbort = () => onAbort()

      let ws: WebSocketLike
      try {
        ws = this.options.createWebSocket ? this.options.createWebSocket(url) : new WebSocket(url)
      } catch {
        fail(new RealtimeBridgeError('VOICE_WS_CREATE_FAILED', 'recoverable', '暂时无法建立语音连接'))
        return
      }
      this.ws = ws
      signal?.addEventListener('abort', onAbort, { once: true })

      const add = (type: 'open' | 'message' | 'error' | 'close', handler: (event: any) => void) => {
        ws.addEventListener(type, handler)
        this.listeners.push({ type, handler })
      }

      this.sessionStartTimer = setTimeout(() => {
        fail(new RealtimeBridgeError('VOICE_SESSION_CREATE_TIMEOUT', 'recoverable', '语音连接超时'))
      }, this.sessionStartTimeoutMs)

      add('open', () => {
        if (settled || this.closed || !this.token) return
        try {
          this.sendRaw({
            type: 'session.start',
            requestId: createRequestId(),
            token: this.token,
            sessionId: this.bridgeSessionIdValue!,
          })
        } catch {
          fail(new RealtimeBridgeError('VOICE_SESSION_START_SEND_FAILED', 'recoverable', '语音会话启动失败'))
        }
      })

      add('message', (event: { data?: unknown }) => {
        if (typeof event?.data !== 'string') return
        const message = parseServerMessage(event.data)
        if (!message) return

        if (message.type === 'error') {
          const error = new RealtimeBridgeError(message.code, message.category, message.message)
          // 空闲超时等 error 消息本身就是结束信号，不依赖 session.closed
          this.options.onMessage?.(message)
          if (settled) {
            this.connected = false
            this.token = null
            this.options.onError?.(error)
            cleanup()
            this.detachAndCloseSocket()
          } else {
            fail(error)
          }
          return
        }

        if (message.type === 'session.created') {
          if (!settled) {
            if (!nonEmptyString(message.sessionId)) {
              fail(new RealtimeBridgeError('VOICE_UPSTREAM_SESSION_ID_INVALID', 'recoverable', '语音会话标识无效'))
              return
            }
            this.upstreamSessionIdValue = message.sessionId
            this.connected = true
            this.token = null
            settled = true
            cleanup()
            resolve({ bridgeSessionId: this.bridgeSessionIdValue!, upstreamSessionId: message.sessionId })
          }
          this.options.onMessage?.(message)
          return
        }

        this.options.onMessage?.(message)
      })

      add('error', () => {
        // WebSocket 原生 error 后通常紧接 close；此处不提前 reject 以保留关闭码信息
      })

      add('close', (event: { code?: number; reason?: string; wasClean?: boolean }) => {
        const closeEvent: RealtimeBridgeCloseEvent = {
          code: typeof event?.code === 'number' ? event.code : 1006,
          reason: typeof event?.reason === 'string' ? event.reason : '',
          wasClean: Boolean(event?.wasClean),
        }
        this.connected = false
        this.token = null
        if (!settled) {
          fail(classifyCloseCode(closeEvent.code))
          return
        }
        cleanup()
        this.detachListeners()
        this.options.onClose?.(closeEvent)
      })
    })
  }

  /** 发送上行音频帧；每帧解码后必须 ∈ [1, 640] 字节，且仅在已连接状态下发送。 */
  sendAudioFrame(pcm: Uint8Array): void {
    if (!this.isConnected) {
      throw new RealtimeBridgeError('VOICE_NOT_CONNECTED', 'recoverable', '语音连接尚未建立')
    }
    if (pcm.length < 1 || pcm.length > VOICE_AUDIO_MAX_FRAME_BYTES) {
      throw new RealtimeBridgeError('VOICE_AUDIO_FRAME_INVALID', 'fatal', '音频帧长度不符合要求')
    }
    this.sendRaw({ type: 'audio.append', pcmBase64: bytesToBase64(pcm) })
  }

  sendResponseCancel(): void {
    this.sendConnected({ type: 'response.cancel' })
  }

  sendPause(): void {
    this.sendConnected({ type: 'session.pause' })
  }

  sendResume(): void {
    this.sendConnected({ type: 'session.resume' })
  }

  sendEnd(): void {
    this.sendConnected({ type: 'session.end' })
  }

  /** 幂等关闭：移除全部监听器、清定时器、关闭 WebSocket，不伪造 session.closed。 */
  close(code = 1000, reason = 'client_close'): void {
    if (this.closed) return
    this.closed = true
    this.connected = false
    this.token = null
    this.pendingAbort?.()
    this.pendingAbort = null
    if (this.sessionStartTimer) {
      clearTimeout(this.sessionStartTimer)
      this.sessionStartTimer = null
    }
    this.detachAndCloseSocket(code, reason)
  }

  private sendConnected(message: VoiceBridgeClientMessage): void {
    if (!this.isConnected) {
      throw new RealtimeBridgeError('VOICE_NOT_CONNECTED', 'recoverable', '语音连接尚未建立')
    }
    this.sendRaw(message)
  }

  private sendRaw(message: VoiceBridgeClientMessage): void {
    if (!this.ws || this.ws.readyState !== WS_OPEN) {
      throw new RealtimeBridgeError('VOICE_NOT_CONNECTED', 'recoverable', '语音连接尚未建立')
    }
    this.ws.send(JSON.stringify(message))
  }

  private detachListeners(): void {
    if (this.ws) {
      for (const { type, handler } of this.listeners) {
        try {
          this.ws.removeEventListener(type, handler)
        } catch {
          //  ignores cleanup errors from fake sockets
        }
      }
    }
    this.listeners = []
  }

  private detachAndCloseSocket(code = 1000, reason = 'client_close'): void {
    const ws = this.ws
    this.detachListeners()
    this.ws = null
    if (ws && ws.readyState !== WS_CLOSED && ws.readyState !== WS_CLOSING) {
      try {
        ws.close(code, reason)
      } catch {
        // close 幂等，忽略已关闭 socket 的异常
      }
    }
  }
}
