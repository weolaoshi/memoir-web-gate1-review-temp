# API_SPEC.md｜接口规范草案 v0.1

本文件是接口方向，不是最终冻结的 OpenAPI。WorkBuddy 应在实现前列出实际路由、请求/响应结构并同步更新本文档。

## 1. REST API 初始范围

- `GET /health`：服务健康检查。
- `POST /api/v1/profiles`：创建老人档案。
- `GET /api/v1/profiles/{profile_id}`：读取档案。
- `POST /api/v1/sessions`：创建会话。
- `GET /api/v1/sessions/{session_id}`：读取会话状态。
- `POST /api/v1/sessions/{session_id}/end`：结束会话。
- `GET /api/v1/sessions/{session_id}/transcripts`：读取转写记录。
- `GET /api/v1/profiles/{profile_id}/sessions`：会话历史。

## 2. 实时语音接口

正式协议必须依据豆包全双工 API 的当前官方文档和实际 SDK/协议验证。不可自行编造事件名、音频编码或鉴权格式。

实现前提交：
- 浏览器到后端的连接方式
- 后端到豆包的连接方式
- 上下行事件映射
- 音频格式、采样率、分帧方式
- 打断/取消语义
- 错误和重连机制
- 会话事件持久化时机

## 3. 通用要求

- 统一错误响应格式。
- 请求校验和合理大小限制。
- 所有会话接口都必须校验访问权限。
- 不在响应中暴露密钥或内部异常堆栈。

## 4. 已实现路由（阶段 0 工程骨架，2026-12-29）

本阶段仅实现健康检查，其余接口待阶段 2 按任务授权实现。

### `GET /health`

- 说明：服务健康检查，同时校验数据库连接（`SELECT 1`）。
- 请求参数：无。
- 成功响应：`200 OK`，`application/json`

```json
{
  "status": "ok",
  "service": "memoir-backend",
  "version": "0.1.0",
  "database": "ok"
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| status | `"ok"` \| `"degraded"` | 数据库可用为 `ok`，否则 `degraded` |
| service | string | 固定为 `memoir-backend` |
| version | string | 后端版本号 |
| database | `"ok"` \| `"error"` | 数据库连接检查结果 |

- 异常说明：数据库异常时不返回堆栈或内部细节，仅返回 `database: "error"`、`status: "degraded"`。
- 其他说明：开发环境（`MEMOIR_ENV != production`）开放 `/docs`（Swagger UI）；CORS 允许来源由 `MEMOIR_CORS_ORIGINS` 配置。


## 5. 实时语音桥接接口（批次二已实现，2026-12-30，待 ChatGPT 复审）

实现：`backend/app/api/voice.py`、`backend/app/services/voice/bridge.py`；桥接协议类型：`frontend/src/types/voice-bridge.ts`。全部接口要求 `Origin` 在白名单内（`VOICE_ALLOWED_ORIGINS`，留空沿用 `MEMOIR_CORS_ORIGINS`；禁止 `*`）。

### `POST /api/v1/voice/session-token`

- 说明：签发短期、默认一次性的语音会话令牌（与签发 `Origin` 及 `sessionId` 绑定）；**响应不含豆包密钥**。
- 请求头：`Origin`（必须命中白名单，否则 `403`）。
- 请求体（可选）：`{ "requestId"?: string }`（仅链路追踪，≤128 字符）。
- 限流：每客户端 IP `VOICE_TOKEN_REQUESTS_PER_MINUTE`（默认 20 次/分钟），超限 `429`。
- 成功响应：`200 OK`

```json
{
  "sessionId": "vs_0123456789abcdef01234567",
  "token": "v1.<payload>.<signature>",
  "expiresAt": "2026-12-30T04:02:00+00:00",
  "maxUses": 1
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| sessionId | string | 语音会话标识（`vs_` 前缀），必须原样放入 `session.start.sessionId` |
| token | string | 短期令牌（默认有效期 120s、一次性；与 `Origin`、`sessionId` 绑定） |
| expiresAt | string | 过期时间（ISO 8601 UTC） |
| maxUses | number | 最大使用次数（默认 1） |

- 错误：`403`（`Origin` 缺失/不在白名单）、`429`（签发频率超限）；不返回内部堆栈。

### `WS /api/v1/voice/realtime`

- 握手：必须携带白名单 `Origin`；非白名单/缺失/白名单含 `*` 以 `1008` 拒绝（未 `accept`，HTTP 403）；全局并发连接超过 `VOICE_MAX_CONNECTIONS`（默认 8）以 `1013` 拒绝。
- 首条消息（`VOICE_AUTH_TIMEOUT_SECONDS` 默认 5s 内）：`{"type":"session.start","requestId":"...","token":"...","sessionId":"..."}`；令牌无效/过期/已用/会话或来源不匹配 → `error{code:"VOICE_SESSION_UNAUTHORIZED",category:"fatal"}` 并以 `4401` 关闭。
- 后续消息（浏览器 → 后端）：`audio.append{pcmBase64}`（解码后 1—640 字节，经缓冲按 640 字节帧转发）、`response.cancel`、`session.pause`、`session.resume`、`session.end`。
- 下行消息（后端 → 浏览器）：`session.created{sessionId}`、`transcript.started{itemId?}`、`transcript.delta{delta,itemId?}`、`transcript.completed{text,itemId?}`、`assistant.text.delta{delta}`、`assistant.text.done{text}`、`assistant.audio.started`、`assistant.audio.delta{pcmBase64}`、`assistant.audio.done`、`response.canceled`、`session.closed`、`error{code,category,message}`（`category` ∈ `recoverable`/`reconnect`/`fatal`；`message` 为内部诊断，不直接展示给老人）。
- 限制（S6）：单条消息 UTF-8 字节数 > `VOICE_MAX_MESSAGE_BYTES`（默认 16384）→ `error{VOICE_MESSAGE_TOO_LARGE}` + `1009`；单连接消息速率超过令牌桶（默认 100 条/秒、突发 200）→ `error{VOICE_RATE_LIMITED}` + `4429`；非法 JSON/缺 `type`/嵌套过深 → `error{VOICE_PROTOCOL_ERROR}` + `1008`；未知类型或重复 `session.start` → `error{VOICE_UNSUPPORTED_MESSAGE}` + `1008`；音频帧非法 → `error{VOICE_AUDIO_FRAME_INVALID}` + `1008`。
- 关闭：`session.end` → 上游 `session.close` → 收 `session.closed` → 回 `session.closed` → 关闭 `1000`；上游未确认 → `error{VOICE_UPSTREAM_CLOSE_UNCONFIRMED, recoverable}` + `1011`（不伪造 `session.closed`）；上游 `error` → 按 `classify_error` 分类转发 `error` 后关闭 `1011`；上游断连 → `error{VOICE_UPSTREAM_DISCONNECTED, reconnect}` + `1011`；空闲超时 → `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` + `1000`（`bridge.py::_finalize` 不发送 `session.closed`，前端必须兼容 `error` 与 WebSocket close，不得依赖 `session.closed` 判断空闲超时结束）；浏览器异常断开时后端兜底关闭上游。
- 认证失败频率：每 IP 超过 `VOICE_AUTH_FAILURES_PER_MINUTE`（默认 10 次/分钟）后，后续连接直接 `error{VOICE_AUTH_RATE_LIMITED, fatal}` + `4401`。
