/**
 * 极简 REST 客户端封装（阶段 0 骨架）。
 * 仅使用原生 fetch，不引入额外 HTTP 库；错误不暴露服务端内部细节。
 */

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function buildUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE_URL}${normalized}`
}

export async function apiGet<T>(path: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(buildUrl(path), { headers: { Accept: 'application/json' } })
  } catch {
    throw new ApiError('暂时没有连上，请检查网络后重试', 0)
  }
  if (!response.ok) {
    throw new ApiError(`请求失败（HTTP ${response.status}）`, response.status)
  }
  return (await response.json()) as T
}

/**
 * 极简 POST 封装（仅原生 fetch，不引入 Axios 等未批准依赖）。
 * 用于语音短期会话令牌签发等轻量 JSON 请求；错误不暴露服务端内部细节。
 */
export async function apiPost<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(buildUrl(path), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    })
  } catch {
    throw new ApiError('暂时没有连上，请检查网络后重试', 0)
  }
  if (!response.ok) {
    throw new ApiError(`请求失败（HTTP ${response.status}）`, response.status)
  }
  return (await response.json()) as T
}
