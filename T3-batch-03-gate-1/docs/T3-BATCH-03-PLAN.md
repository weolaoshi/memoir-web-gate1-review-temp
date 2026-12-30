# T3-BATCH-03 实施规划（REVISION-02｜六项技术裁决落实版）

- 日期：2026-12-30
- 任务性质：**实施规划修订，不是编码任务**。本轮只修改规划及必要的项目决策/任务文档；未开始任何业务编码。
- 基线代码提交：私有仓库 `weolaoshi/memoir-web` `382eb11`（T3-batch-02-REVISION-01 修复后）；公开复审 `weolaoshi/memoir-review-deliveries/T3-batch-02-revision-01/`。
- 修订依据：ChatGPT 对 `T3-BATCH-03-PLAN` 正式作出的六项技术裁决（空闲超时、前端错误码归一、两类 `sessionId` 区分、暂停与恢复及 8 分钟保守上限、远端关闭超时 5000ms、Q11 本地 VAD 打断两步确认），以及将原六个子任务合并为**三个交付门**的组织决定。
- 状态：**待 ChatGPT 独立复审与用户正式授权**；交付门一已按用户正式授权完成实现与测试、集中提交复审证据（待 ChatGPT 独立复审），交付门二、三未开始编码，不得一次性全部实现后交付。

---

## 0. 六项正式裁决落实对照表

| # | 正式裁决（已确定，不再是待决项） | 落实位置 | 落实交付门 |
|---|---|---|---|
| 1 | **空闲超时**：以 `backend/app/services/voice/bridge.py` 真实行为为准——发送 `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` 后关闭 WebSocket，**不保证发送 `session.closed`**；修正 `docs/API_SPEC.md` 描述，不修改后端业务行为；前端必须同时兼容 `error` 与 WebSocket close，不依赖 `session.closed` | §B.1、§D.1、§D.7、§C 门一/门三、§G | 门一（协议解析与 `API_SPEC.md` 同步修正）+ 门三（生命周期测试验证） |
| 2 | **前端错误码归一**：以服务端 `category` 为优先依据（`fatal → FATAL_FAILURE`；`recoverable`/`reconnect → RECOVERABLE_FAILURE`）；已知后端码映射到现有 `CONVERSATION_ERROR_CODES` 及通俗中文文案；优先复用现有枚举，不为每个后端码新增一套枚举；不向老人展示技术错误码；不改状态机状态/事件定义 | §D.4、§C 门二、§E | 门二（归一实现与文案映射）+ 门三（全链路验证） |
| 3 | **两类 `sessionId` 区分**：`session.start.sessionId` 为 `vs_` 开头令牌绑定会话 ID；`session.created.sessionId` 为豆包上游会话 ID；前端适配器分别保存为 `bridgeSessionId` 与 `upstreamSessionId`，禁止混用 | §D.1、§C 门一/门三 | 门一（建立与存储）+ 门三（重建时分别管理） |
| 4 | **暂停与恢复**：短暂停留原会话；暂停停止麦克风采集与本地播放并发送 `session.pause`；恢复重新获取麦克风并发送 `session.resume`；设置**可配置的 8 分钟保守暂停上限**，超上限后恢复时重新签发令牌、创建新 WebSocket 与新上游会话；注明 8 分钟是本项目保守产品策略而非豆包官方精确失效时间；不得假定 mute/unmute 可无限期保活；暂停期间不得持续录音 | §D.5、§C 门三、§E | 门三 |
| 5 | **远端关闭超时**：不修改 `ConversationCloseTask` 全局默认值 3000ms；仅在 `ConversationView` 创建 `ConversationController` 时显式传入 `remoteCloseTimeoutMs = 5000`；正常结束必须等待真实 `session.closed`；超时如实记录 `remote_timeout`；不得伪造远端关闭确认，不得为进入 `ended` 伪造 `CLOSED` | §D.5、§C 门三、§E | 门二（页面接线预留参数）+ 门三（显式传参、超时与测试） |
| 6 | **Q11 AI 播报期间打断**：本地 VAD 及时触发，上游 `response.canceled` 确认完成；VAD 须设计连续音频帧/持续时间阈值，避免环境噪声与扬声器回声误触发；不得只等 `transcript.started` 才停播；不得把本地停播等同服务端已取消；超时未收到 `response.canceled` 不得假装进入 `listening`，如实进入可恢复错误状态；明确采集与转写归属 | §B.2、§D.4、§C 门二/门三、§E | 门二（VAD、两步确认、归属规则）+ 门三（超时与恢复测试） |

---

## A. 当前代码结构与现状

### A.1 已具备（已实现，不得推翻重写）

| 模块 | 现状 | 关键事实 |
|---|---|---|
| 纯 TypeScript 状态机 | ✅ 已实现 | `domain/conversation/transition.ts`：11 状态 / 17 事件、终态保护、`speaking → interrupted → listening` 两步语义、`interrupted` 拒绝 `AI_AUDIO_FINISHED`；33 例组合矩阵单测 |
| 交谈控制器 | ✅ 已实现 | `ConversationController`：唯一调用 `transitionConversation`；命令 `start/pause/resume/end/retryRecovery/resave`；`handleAdapterEvent` 接收 10 类 `AdapterFactEvent`；`connectAttemptToken` 异步操作防竞态；`handleVisibilityChange` / `leavePage` / `dispose`；`remoteCloseTimeoutMs` 构造参数（默认 3000ms，**本规划不改默认值**） |
| 独立关闭任务 | ✅ 已实现 | `ConversationCloseTask`：`local_release_status` 三态、`remote_close_confirmed/timed_out/failed` 严格区分、`close_outcome` 四态、超时定时器独立于 Vue 生命周期 |
| 浏览器麦克风适配器 | ✅ 已实现 | `BrowserVoiceAdapter`：`getUserMedia({audio:true})` 仅在 `connect()` 调用；`connectRequestToken` 异步授权竞态保护与迟到流停轨；`pauseCapture`/`releaseLocalResources` 逐轨容错释放；**不上传音频、不连网络、不播放** |
| 交谈页 UI | ✅ 已实现 | `ConversationView.vue`：11 状态正式文案与按钮（方案 A）、`visibilitychange`/`pagehide`/`onBeforeRouteLeave`/`onBeforeUnmount` 接线；生产默认 `new ConversationController({ adapter: createBrowserVoiceAdapter() })`；`messages = props.messages ?? []`（生产恒空） |
| 消息展示组件 | ✅ 已实现 | `ConversationMessages.vue` + `ConversationTranscriptBlock.vue` + `ConversationMessage{id,speaker,text,createdAt?}`；仅展示，无数据源（`ConversationMessageSource` 接口未实现） |
| 桥接协议类型 | ✅ 仅类型 | `frontend/src/types/voice-bridge.ts`：上行 6 类、下行 12 类、音频常量（16k/20ms/640B 上行；24k pcm_s16le 下行）；**无运行时客户端** |
| 后端令牌与 WS 端点 | ✅ 已实现 | `POST /api/v1/voice/session-token` 签发 HMAC-SHA256 短期一次性令牌（`vs_` 会话 ID、绑定 Origin）；`WS /api/v1/voice/realtime` 握手前 Origin 白名单 + 连接数校验，首条 `session.start` 授权 |
| 后端桥接与客户端 | ✅ 已实现 | `bridge.py` 双向转发、下行 12 类映射、限流、关闭序列、不伪造 `session.closed`；`DoubaoRealtimeClient`（含 REVISION-01 创建失败连接清理）；`MockDoubaoClient` 默认、不联网 |
| 后端安全 S1—S8 | ✅ 已实现 | Origin 校验、`*` fail closed、SecretStr 密钥仅后端、消息大小/连接数/速率限制、日志不记录密钥/令牌/音频/正文；`vite.config.ts` `/api` 代理含 `ws: true` |

### A.2 尚未接通（三个交付门计划实现，当前均不存在）

前端 WebSocket 运行时客户端、令牌获取、AudioWorklet 重采样与 int16 PCM 编码、640 B 分帧与实时节奏发送、下行 24 kHz PCM 解码与播放队列、本地 VAD 打断、消息聚合数据源、`RealtimeVoiceAdapter`、生产 `closeRemoteSession`、8 分钟暂停上限与新会话重建、错误码归一、网络 `offline/online` 监听；`ConversationView.vue` 生产 `messages` 仍恒空。

---

## B. 完整技术链路

### B.1 正常实时语音交谈链路

```mermaid
flowchart TD
    A["老人开口说话"] --> B["浏览器 AudioWorklet 采集<br/>getUserMedia(mono, 目标 16kHz)"]
    B --> C["重采样 16kHz / mono / int16 小端<br/>20ms 640B 分帧<br/>Base64 编码"]
    C --> D["RealtimeVoiceAdapter<br/>WS audio.append{pcmBase64}<br/>按实时节奏发送，非批量突发"]
    D --> E["FastAPI WS /api/v1/voice/realtime<br/>Origin+令牌已授权 / 大小+速率限制"]
    E --> F["bridge.py: decode_audio_frame 校验 ≤640B<br/>PcmFrameSplitter 缓冲 → 640B 帧"]
    F --> G["DoubaoRealtimeClient<br/>input_audio_buffer.append"]
    G --> H["豆包 Seeduplex 3.0<br/>session.model=1.2.6.1"]
    H --> I1["conversation.item.input_audio_transcription.*"]
    H --> I2["response.output_text.*"]
    H --> I3["response.output_audio.* (pcm_s16le 24k)"]
    I1 --> J["bridge.py map_doubao_event<br/>transcript.started/delta/completed"]
    I2 --> K["bridge.py map_doubao_event<br/>assistant.text.delta/done"]
    I3 --> L["bridge.py map_doubao_event<br/>assistant.audio.started/delta/done"]
    J --> M["ConversationMessageStore<br/>串行聚合 → ConversationMessage[]"]
    K --> M
    M --> N["ConversationView<br/>ConversationMessages 展示"]
    J --> O["AdapterFactEvent<br/>USER_INPUT_STARTED / USER_INPUT_COMPLETED"]
    O --> P["ConversationController<br/>transitionConversation"]
    L --> Q["浏览器 AudioContext(24000)<br/>PCM 解码 + 队列播放"]
    L --> R["AdapterFactEvent<br/>AI_AUDIO_STARTED / AI_AUDIO_FINISHED"]
    R --> P
    P --> N
```

**建连前置链路**：`ConversationController.start()` → `START` → `connecting` → `RealtimeVoiceAdapter.connect()` 并行执行 `BrowserVoiceAdapter.connect()`（麦克风授权）与 `POST /api/v1/voice/session-token`（带白名单 `Origin`，保存 `bridgeSessionId` 与短期令牌）→ `WS /api/v1/voice/realtime` → 首条 `session.start{requestId, token, sessionId: bridgeSessionId}` → 收到后端 `session.created{sessionId}`（保存为 `upstreamSessionId`）→ `connect()` resolve → 控制器派发 `CONNECTED` → `listening`。

**空闲超时真实行为（裁决 1）**：`bridge.py::_finalize` 在 `reason_up == "idle_timeout"` 时发送 `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` 后关闭 WebSocket，**不保证发送 `session.closed`**。前端必须同时监听 `error` 与 WebSocket close，不依赖 `session.closed` 判断结束。

### B.2 AI 播报期间老人打断 AI 的完整链路（裁决 6）

```mermaid
sequenceDiagram
    participant E as 老人
    participant V as 本地 VAD<br/>(连续帧/时长阈值 + 回声门限)
    participant A as RealtimeVoiceAdapter<br/>(含本地播放/上行采集)
    participant C as ConversationController
    participant S as 状态机
    participant B as 后端 bridge.py
    participant D as 豆包 Seeduplex

    Note over A,D: 当前处于 speaking（AI 音频正在播放）
    E->>V: 开口说话（无独立打断按钮）
    V->>A: 连续多帧超阈值且持续 ≥ 配置时长<br/>(排除环境噪声与扬声器回声)
    A->>A: 第一步：立即停止本地 AI 播放<br/>清空待播音频队列
    A->>C: handleAdapterEvent(USER_INTERRUPTED)
    C->>S: transitionConversation(speaking, USER_INTERRUPTED)
    S-->>C: interrupted（界面「优先听您讲」）
    A->>B: WS response.cancel
    B->>D: response.cancel
    D-->>B: response.canceled
    B-->>A: response.canceled
    A->>C: 第二步：handleAdapterEvent(INTERRUPT_CONFIRMED)
    C->>S: transitionConversation(interrupted, INTERRUPT_CONFIRMED)
    S-->>C: listening（「正在听您讲」）

    alt 等待 response.canceled 超时（可配置）
        A->>C: handleAdapterEvent(RECOVERABLE_FAILURE<br/>{code: INTERRUPT_CONFIRM_TIMEOUT, source: service})
        C->>S: interrupted → recoverable_error
        Note over C: 不假装 listening；<br/>老人点「重试」重建全新会话
    end
```

**硬性规则（裁决 6 落实）**：
1. **本地 VAD 负责及时检测与打断**：必须基于连续音频帧数与持续时间阈值（并设环境噪声/扬声器回声门限），不得单帧噪声误触发；不得只等 `transcript.started` 才停播。
2. **上游 `response.canceled` 负责确认取消**：`USER_INTERRUPTED` 只表示本地已感知并停止播放，**不等于服务端已取消**；只有收到 `response.canceled` 才派发 `INTERRUPT_CONFIRMED`。
3. **超时不伪造**：等待 `response.canceled` 超时时如实派发 `RECOVERABLE_FAILURE`（建议错误码 `INTERRUPT_CONFIRM_TIMEOUT`，`source: 'service'`），进入 `recoverable_error`，不假装进入 `listening`。
4. **采集与转写归属（明确）**：
   - 上行 `audio.append` 只来自麦克风采集链，**绝不取本地 AI 播放输出**（避免 AI 自己的音频被送入上行或被误归入老人转写）；
   - 本地 VAD 分析麦克风输入并需结合回声门限/回声消除，避免把扬声器里的 AI 声音误判为用户开口；
   - 老人转写只以服务端 `transcript.*`（由上游识别老人语音产生）为准；打断期间迟到的 `assistant.audio.delta` 直接丢弃，不播放、不聚合入老人转写；
   - 状态机 `interrupted` 拒绝 `AI_AUDIO_FINISHED`（已实现），不得由播报完成事件恢复 `listening`。

---

## C. 三个交付门（原六项子任务合并，技术内容不删减）

### C.0 交付门与原子任务对应表

| 交付门 | 合并原子任务 | 核心内容 | 前置依赖 | 复审要求 |
|---|---|---|---|---|
| **交付门一：桥接与上行音频** | 原 `T3-BATCH-03-1` + `03-2` | WebSocket 桥接客户端、令牌获取、上下行协议解析基础、浏览器音频采集、AudioWorklet、重采样、int16 PCM 编码、640 B 分帧、实时节奏发送、单测与集成测试；同步修正 `docs/API_SPEC.md` 空闲超时描述 | 无（基线 `382eb11`） | 集中提交一次完整证据，等待 ChatGPT 独立复审通过后进入门二 |
| **交付门二：下行与完整交谈** | 原 `T3-BATCH-03-3` + `03-4` | 下行 PCM 解码、24 kHz 播放队列、立即停播与清空队列、用户转写与 AI 回复消息聚合、本地 VAD 打断、`response.cancel`/`response.canceled` 两步确认、`RealtimeVoiceAdapter`、`ConversationController` 接线、`ConversationView` 接线、错误码归一、单测与集成测试 | 交付门一通过 | 同上 |
| **交付门三：会话生命周期与完整测试** | 原 `T3-BATCH-03-5` + `03-6` | 暂停/恢复、8 分钟保守上限与超时后新会话重建、结束与远端确认、5000ms 页面级远端关闭超时、断线后人工点击重试、全部音频/WebSocket/AudioContext/定时器资源释放、切后台/离页/销毁处理、Mock 模式全链路自动化测试、真实豆包联调准备清单 | 交付门二通过 | 同上；全部通过后仍须用户单独授权方可真实联调 |

### C.1 交付门一：桥接与上行音频

- **状态（2026-12-30）**：**已实现，待 ChatGPT 独立复审**；仅实施门一，门二、门三未开始。
- **目标**：建立浏览器到后端的安全实时通道，并把真实麦克风音频转换为符合后端/豆包约束的 640 B 帧按实时节奏发送。
- **涉及文件**：
  - 新增 `frontend/src/controllers/voice/realtimeBridgeClient.ts`（WS 客户端、令牌获取、6 类上行发送、12 类下行解析基础、关闭码与 `error` 处理、幂等 `close()`）；
  - 修改 `frontend/src/api/http.ts`（新增 `apiPost`，仅原生 `fetch`，不引入 Axios）；
  - 新增 `frontend/src/controllers/voice/audioWorklet.ts`、`pcm-processor.worklet.ts`、`audioCapturePipeline.ts`；
  - 新增 `frontend/tests/realtime-bridge-client.spec.ts`、`audio-capture-pipeline.spec.ts`；
  - 文档同步：`docs/API_SPEC.md` §5 空闲超时描述修正（以 `bridge.py` 真实行为为准，**不改后端业务代码**）；`docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`。
- **接口与约束**：
  - `POST /api/v1/voice/session-token` → `{sessionId, token, expiresAt, maxUses}`；`session.start{requestId, token, sessionId}` 中 `sessionId` 为令牌绑定的 `vs_` ID，保存为 `bridgeSessionId`；`session.created{sessionId}` 保存为 `upstreamSessionId`（裁决 3）；
  - 上行音频：16 kHz / mono / int16 小端 / 20 ms 640 B；每个 `audio.append` 解码后 **≤640 字节**（`bridge.py::decode_audio_frame` 拒绝 >640 B）；按实时节奏发送（~50 帧/秒，低于 100 条/秒令牌桶），**不得批量突发发送**；
  - 空闲超时以 `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` + WS close 为准，不依赖 `session.closed`（裁决 1）；
  - HTTPS 页面使用 `wss://`，本地开发走 `/api/v1/voice/realtime`（Vite 代理 `ws: true`）；令牌与音频不写入日志/UI。
- **验收标准**：令牌与 `session.start` 字段一致；两类 `sessionId` 分离存储；输出帧 640 B（或 ≤640 B 明确分片）、int16 小端、16 kHz；`pause()/stop()` 后零帧产出；`AudioContext` 与节点全部释放；`close()` 幂等；`error`/异常关闭如实上报；`docs/API_SPEC.md` 与后端行为一致。
- **测试矩阵**：伪 `WebSocket` / 伪 `fetch` 单测（建连、首条消息、令牌失败、关闭码、空闲超时 error+close）；伪 `AudioContext`/Worklet 单测（采样率、字节序、帧长、节奏、资源释放）；与 `bridge.py` 的协议集成测试（640 B 分帧、超限拒绝、速率限制）。
- **风险**：AudioWorklet 在老浏览器/非安全上下文不可用（已有 `INSECURE_CONTEXT`/`MIC_UNSUPPORTED` 码）；手机端实际输入采样率可能非 16 kHz，须重采样；SMB 盘构建与 Worklet 打包路径需实测。

### C.2 交付门二：下行与完整交谈

- **目标**：完成下行音频播放、消息展示聚合、本地 VAD 打断两步确认，并通过 `RealtimeVoiceAdapter` 与 `ConversationController`/`ConversationView` 接通真实交谈。
- **涉及文件**：
  - 新增 `frontend/src/controllers/voice/audioPlaybackQueue.ts`、`conversationMessageStore.ts`、`localVad.ts`、`RealtimeVoiceAdapter.ts`；
  - 修改 `frontend/src/views/elder/ConversationView.vue`（生产使用 `RealtimeVoiceAdapter` 与消息数据源；按裁决 5 在创建 `ConversationController` 时显式传入 `remoteCloseTimeoutMs = 5000`，本门先接线预留，门三完成超时验证）；
  - 错误码归一映射（复用 `frontend/src/controllers/conversation/{types,errors}.ts` 与 `frontend/src/content/copy.ts` 现有枚举与通俗文案，**不改状态机状态和事件定义**）；
  - 新增 `frontend/tests/{audio-playback-queue,conversation-message-store,local-vad,realtime-voice-adapter}.spec.ts` 及与 `ConversationController` 的联合集成测试。
- **接口与裁决落实**：
  - 下行 24 kHz `pcm_s16le`：`assistant.audio.started/delta/done` → `AudioContext({sampleRate:24000})` 解码播放，`stopAndClear()` 立即停播并清空队列；
  - 消息聚合：`transcript.delta` 累积 + `transcript.completed.text` 定稿（elder）；`assistant.text.delta` 累积 + `assistant.text.done.text` 定稿（assistant）。**`assistant.text.delta` 当前没有稳定 `itemId`/`responseId`，MVP 使用串行单缓冲、一次只聚合一轮 AI 回复，不扩展后端协议、不宣称支持并发精确归组**；
  - **裁决 6（VAD + 两步确认）**：见 §B.2；VAD 连续帧/持续时间阈值可配置，含噪声与回声门限；`response.canceled` 是 `INTERRUPT_CONFIRMED` 的唯一依据；超时进入 `recoverable_error`；采集/转写归属按 §B.2 第 4 项；
  - **裁决 2（错误码归一）**：以服务端 `category` 优先（`fatal → FATAL_FAILURE`；`recoverable`/`reconnect → RECOVERABLE_FAILURE`），已知后端码映射到现有 `CONVERSATION_ERROR_CODES` 与老人易懂中文文案，不展示技术码，不新增枚举；
  - 事件翻译表（依据 `AdapterFactEvent` 实际约束）：`session.created` 仅记录 `upstreamSessionId`（`CONNECTED` 由 `connect()` resolve 触发）；`transcript.started` → `USER_INPUT_STARTED`；`transcript.completed` → `USER_INPUT_COMPLETED`；`assistant.audio.started` → `AI_AUDIO_STARTED`（可选先 `AI_RESPONSE_STARTED`）；`assistant.audio.done` → `AI_AUDIO_FINISHED`（`interrupted` 中不发）；`response.canceled` → `INTERRUPT_CONFIRMED`；`error`/异常关闭 → `RECOVERABLE_FAILURE`/`FATAL_FAILURE`；`session.closed` 供结束流程确认或直接按可恢复错误，**适配器不得直接发 `CLOSED`**（控制器独占）。
- **验收标准**：mock 模式从「开始讲述」到「正在听您讲」真实运行并展示 `（模拟转写）`/`（模拟回复）`；VAD 不被单帧噪声/AI 回声误触发；打断两步语义与超时如实报错；消息不重复、归属正确；错误码归一且无技术码外泄；状态机文件零改动。
- **测试矩阵**：播放队列与 `stopAndClear()`、消息聚合串行单缓冲、VAD 阈值/回声误触发与真实开口、打断两步与超时、错误码归一逐码映射、控制器联合集成（11 状态推进）。
- **风险**：VAD 阈值需真机实测调参；真实下行字段候选键未固化；串行单缓冲不支持并发多轮精确归组（已明确MVP边界）。

### C.3 交付门三：会话生命周期与完整测试

- **目标**：完成暂停/恢复与 8 分钟上限、结束与远端确认、断线人工重试、全量资源释放与 Mock 模式全链路自动化测试，形成真实联调准备清单。
- **涉及文件**：`RealtimeVoiceAdapter.ts`（`pauseCapture`/`releaseLocalResources`/`closeRemoteSession`/暂停计时与重建）、`ConversationView.vue`（显式 `remoteCloseTimeoutMs = 5000` 及生命周期接线）、`frontend/tests/realtime-voice-adapter-lifecycle.spec.ts`、`frontend/tests/realtime-voice-e2e.spec.ts`（或 Playwright `frontend/e2e/t13-batch-03.spec.ts` 扩展 `micStub.ts`）、联调准备清单文档。
- **接口与裁决落实**：
  - **裁决 4（暂停/恢复 + 8 分钟上限）**：暂停时停止麦克风采集与本地播放（释放音轨、清队列）并发送 `session.pause`（后端 → `input_audio_mute.commit`）；恢复时重新获取麦克风并发送 `session.resume`（→ `input_audio_unmute.commit`），经 `connecting → CONNECTED → listening`；设置**可配置的 8 分钟（480000 ms）保守暂停上限**（本项目保守产品策略，**不是豆包官方精确失效时间**；不得假定 mute/unmute 可无限期保活；暂停期间不得持续录音）；超过上限后恢复时重新签发令牌、创建新 WebSocket 与新上游会话（分别重置 `bridgeSessionId` 与 `upstreamSessionId`）；
  - **裁决 5（远端关闭超时）**：**不改 `ConversationCloseTask` 全局默认值 3000ms**；仅在 `ConversationView` 创建 `ConversationController` 时显式传入 `remoteCloseTimeoutMs = 5000`；`closeRemoteSession()` 发送 `session.end` 并等待真实 `session.closed`；超时如实记录 `remote_timeout`，不得伪造远端确认或为进入 `ended` 伪造 `CLOSED`；
  - 断线/重连：WS 异常关闭或 `error` → `RECOVERABLE_FAILURE`，**不静默自动重连**；仅在老人点击「重试」时由 `retryRecovery()` 重建全新会话；不重放未确认音频、不重复播放已播 AI 回复；
  - 资源释放：麦克风 `MediaStreamTrack`、AudioWorkletNode、`AudioContext`、播放队列、WebSocket、事件监听、暂停计时器与外部关闭超时定时器全部释放；幂等；失败如实记录；
  - 生命周期：`visibilitychange` hidden / `pagehide` / `onBeforeRouteLeave` / `dispose` 后台零录音、零播放，迟到事件不驱动已销毁页面（复用既有控制器与 `BrowserVoiceAdapter` 竞态保护）。
- **验收标准**：正常结束 `remote_confirmed`；后端未确认如实 `remote_timeout` 且不被伪造；本地释放失败不进入 `ended`；8 分钟内暂停/恢复复用原会话，超 8 分钟恢复重建新会话；断线人工重试无静默重连；无任何资源泄漏。
- **测试矩阵（Mock 全链路）**：完整交谈流程；打断与 `response.canceled` 超时；暂停/恢复（含 8 分钟上限模拟与超时重建）；结束与 `remote_confirmed`/`remote_timeout`/`remote_failed`；断线人工重试；切后台/离页/销毁释放（音轨 `stop()` 计数、AudioContext 关闭、WS 关闭、定时器清理）；错误码归一与 S7 日志无 Key/令牌/音频/正文；后端全量回归 + 前端全量单测与构建。
- **风险**：移动端 `pagehide` 与网络切换时序不可靠；8 分钟策略与真实上游失效时间差异需真机联调确认；8 分钟后重建会丢失当前上下文（产品策略接受）；真实联调需用户单独授权（§F）。

---

## D. 接口契约（依据实际代码与已确认豆包协议）

### D.1 建立会话、鉴权与空闲超时（裁决 1、3）

| 步骤 | 实际实现 | 字段 / 约束 |
|---|---|---|
| 1. 签发令牌 | `POST /api/v1/voice/session-token`（`api/voice.py:45`） | 请求头 `Origin` 必须命中 `VOICE_ALLOWED_ORIGINS`（留空沿用 `MEMOIR_CORS_ORIGINS`，禁止 `*`）；可选体 `{requestId?: string}`；限流 20 次/分/IP；成功 `{sessionId:"vs_...", token:"v1.<payload>.<sig>", expiresAt, maxUses:1}`；403/429 |
| 2. 建立 WS | `WS /api/v1/voice/realtime`（`api/voice.py:72`） | 握手前 Origin 白名单（失败 1008）、并发连接数（默认 8，失败 1013）；HTTPS 页面必须 `wss://`；Vite dev 代理 `/api` 已含 `ws: true` |
| 3. 首条消息 | `session.start`（`bridge.py:144,597`） | `{type:"session.start", requestId, token, sessionId}`；5s 超时；令牌绑定 `Origin` 与 `sessionId`、一次性消耗；非法/过期/重复 → `error{VOICE_SESSION_UNAUTHORIZED, fatal}` + 4401 |
| 4. 上游创建 | `client.open()` → `session.created` | 后端回 `{"type":"session.created","sessionId": upstream_session_id}`（`bridge.py:679`） |
| 5. 空闲超时 | `bridge.py::_finalize` `reason_up == "idle_timeout"` | 发送 `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` → `_safe_close_upstream` → `_try_close(1000)`；**不发送 `session.closed`**（`docs/API_SPEC.md:103` 旧描述与代码不一致，门一同步修正文档）；前端兼容 `error` 与 WS close，不依赖 `session.closed` |

**裁决 3（两类 `sessionId` 严格区分）**：

| 字段 | 来源 | 前端保存字段 | 禁止事项 |
|---|---|---|---|
| `session.start.sessionId` | `POST /session-token` 响应 `sessionId`（`vs_` 前缀，令牌绑定） | `bridgeSessionId` | 不得用于展示豆包会话、不得当作 `upstreamSessionId` |
| `session.created.sessionId` | `client.open()` 返回的豆包 `session.id`（mock 为 `mock-...`） | `upstreamSessionId` | 不得用于令牌校验或 `session.start` |

### D.2 音频格式与发送节奏

| 方向 | 规格 | 代码依据 |
|---|---|---|
| 浏览器 → 后端 | PCM / mono / 16000 Hz / int16 小端 / 20 ms 640 B，Base64 放入 `audio.append.pcmBase64`；**每个 `audio.append` 解码后 ≤640 字节**；**按实时节奏发送，不得批量突发发送** | `voice-bridge.ts:19-24,62-66`；`bridge.py:173-184`；`doubao_protocol.py::PcmFrameSplitter` 与 `build_audio_append` |
| 后端 → 浏览器 | PCM s16le / 24000 Hz，Base64 放入 `assistant.audio.delta.pcmBase64` | `voice-bridge.ts:27-30,147-151`；`doubao_protocol.py::build_session_create`；`mock_doubao.py:32-34`（960 B/20 ms） |

### D.3 消息协议（完整，来自 `voice-bridge.ts` 与 `bridge.py`）

**上行（浏览器 → 后端）**：`session.start{requestId,token,sessionId}`（仅首条）、`audio.append{pcmBase64}`、`response.cancel`、`session.pause`、`session.resume`、`session.end`。

**下行（后端 → 浏览器）**：`session.created{sessionId}`、`transcript.started{itemId?}`、`transcript.delta{delta,itemId?}`、`transcript.completed{text,itemId?}`、`assistant.text.delta{delta}`、`assistant.text.done{text}`、`assistant.audio.started`、`assistant.audio.delta{pcmBase64}`、`assistant.audio.done`、`response.canceled`、`session.closed`、`error{code,category,message}`。

**上行 → 后端/豆包映射**（`bridge.py:455-473`）：`audio.append` → `input_audio_buffer.append`（640 B 帧）；`response.cancel` → `response.cancel`；`session.pause` → `input_audio_mute.commit`；`session.resume` → `input_audio_unmute.commit`；`session.end` → `close_gracefully()`（`session.close → session.closed → 断 WS`），确认后回 `session.closed` + 1000。

### D.4 错误码归一与打断失败（裁决 2、6）

**归一原则**：以服务端 `category` 为优先依据：`fatal → FATAL_FAILURE`；`recoverable` / `reconnect → RECOVERABLE_FAILURE`。已知后端错误码优先映射到现有 `CONVERSATION_ERROR_CODES` 与通俗中文文案（复用 `copy.ts` 中 `getConversationErrorCopy` 既有条目与默认文案），**不为每个后端错误码新增一套前端枚举，不向老人直接展示技术错误码，不修改状态机状态与事件定义**。

| 后端错误码 / 类别（`bridge.py:73-86`） | category | 归一目标 | 文案处理 |
|---|---|---|---|
| `VOICE_SESSION_UNAUTHORIZED`、`VOICE_AUTH_RATE_LIMITED`、`VOICE_PROTOCOL_ERROR`、`VOICE_UNSUPPORTED_MESSAGE`、`VOICE_AUDIO_FRAME_INVALID`、`VOICE_MESSAGE_TOO_LARGE`、`VOICE_CONFIG_ERROR`；豆包 `fatal`（如 `55000001 InvalidSpeaker`、`50000000 found unknown escape character`） | fatal | `FATAL_FAILURE` | 复用现有 `FATAL_SESSION_ERROR` 等文案，不展示技术码 |
| `ASR_FAILED`、`VOICE_UPSTREAM_CONNECT_FAILED`、`VOICE_SESSION_IDLE_TIMEOUT`、`VOICE_UPSTREAM_CLOSE_UNCONFIRMED`、`VOICE_RATE_LIMITED`、`VOICE_UPSTREAM_DISCONNECTED`、`VOICE_UPSTREAM_PROTOCOL_ERROR`；豆包 `recoverable`/`reconnect` | recoverable / reconnect | `RECOVERABLE_FAILURE` | 复用 `VOICE_SERVICE_UNAVAILABLE`、默认可恢复文案 |
| 打断确认超时（前端本地判定） | — | `RECOVERABLE_FAILURE`（`INTERRUPT_CONFIRM_TIMEOUT`，`source: 'service'`） | 复用默认可恢复文案，不假装进入 `listening` |

### D.5 暂停、恢复与关闭流程（裁决 4、5）

- **暂停/恢复（短暂停留原会话）**：暂停 → 停采集 + 停播 + 发 `session.pause`；恢复 → 重新获取麦克风 + 发 `session.resume`；**可配置 8 分钟保守暂停上限**（本项目产品策略，非豆包官方精确失效时间；不得假定 mute/unmute 无限期保活；暂停期间不得持续录音）；超上限恢复 → 重新签发令牌、创建新 WebSocket 与新上游会话。
- **正常关闭**：`session.end` → 后端 `_safe_close_upstream`（`session.close` → 等 `session.closed` → 断 WS）→ 若 `confirmed` 回 `session.closed` + 1000；否则 `error{VOICE_UPSTREAM_CLOSE_UNCONFIRMED, recoverable}` + 1011（不伪造 `session.closed`）。
- **前端关闭超时（裁决 5）**：`ConversationCloseTask` 全局默认 **3000ms 不改**；仅 `ConversationView` 创建 `ConversationController` 时显式传 `remoteCloseTimeoutMs = 5000`；正常结束必须等待真实 `session.closed`；超时如实记 `remote_timeout`，不得伪造远端确认、不得为进入 `ended` 伪造 `CLOSED`。
- 上游主动 `session.closed` 直接转发并 1000；浏览器异常断开时后端兜底关闭上游。

### D.6 必须遵守的既有设计红线

状态机 `domain/conversation/transition.ts` 不改；页面不直接操作底层语音状态、不绕过 `ConversationController`；`BrowserVoiceAdapter` 权限竞态与逐轨释放逻辑不破坏；沿用 T3.1 新版豆包协议与错误分类；`session_auth.py`、`limiters.py`、`api/voice.py`、`bridge.py` 的 S1—S8 实现不改；不引入 Redis / 微服务 / Pinia / Axios 等未批准依赖；密钥只留后端；默认 `VOICE_PROVIDER=mock`。

### D.7 风险清单更新（已裁决事项移出「待决定」）

| 状态 | 事项 | 说明 |
|---|---|---|
| ✅ 已裁决 | 空闲超时是否发 `session.closed`、前端错误码体系、两类 `sessionId`、暂停/恢复与保活上限、远端关闭超时、Q11 打断归属 | 见 §0 六项正式裁决；**不再列为待 ChatGPT 决定** |
| ⚠️ 剩余技术风险 | 本地 VAD 阈值与回声误触发 | 连续帧/时长阈值与回声门限需真机实测调参；门二实现、门三全链路验证 |
| ⚠️ 剩余技术风险 | 8 分钟保守上限与真实上游失效差异 | 8 分钟为本项目产品策略而非官方精确时间；超上限重建会丢失当前上下文（产品策略接受）；真实保活需联调确认 |
| ⚠️ 剩余技术风险 | 下行字段候选键与 `assistant.text.delta` 无关联 ID | 真实豆包字段名待联调固化；MVP 串行单缓冲、一次只聚合一轮 AI 回复，不扩展后端协议、不宣称并发精确归组 |
| ⚠️ 剩余技术风险 | AudioWorklet 兼容性与移动端采样率 | 老浏览器/非安全上下文不可用；手机实际采样率需重采样到 16 kHz；SMB 盘构建路径需实测 |
| ⚠️ 剩余技术风险 | 页面 `pagehide` 与网络切换时序 | 移动端不可靠，依赖控制器既有幂等清理与后端兜底关闭 |
| ⚠️ 剩余技术风险 | 真实联调费用与账号准备 | 需用户单独授权与本人操作，见 §F |

---

## E. Mock 模式测试方案（按三交付门分配）

| 层 / 交付门 | 工具与替身 | 覆盖内容 |
|---|---|---|
| 门一单测与集成 | Vitest + jsdom；伪 `WebSocket`、伪 `fetch`、伪 `AudioContext`/`AudioWorkletNode` | 令牌与 `session.start`、两类 `sessionId` 分离、12 类下行解析基础、`error`+close 空闲超时兼容、幂等关闭、16 kHz/int16/640 B 分帧与实时节奏、资源释放 |
| 门二单测与集成 | Vitest + `ConversationController` + `RealtimeVoiceAdapter` + 可控桥接替身 | 24 kHz 播放队列与 `stopAndClear()`、消息串行聚合、本地 VAD 连续帧/时长阈值与回声误触发、打断两步确认与 `response.canceled` 超时、错误码 `category` 归一与文案映射、11 状态推进 |
| 门三全链路（新增） | Playwright + `installMicSimulation` + 本地 FastAPI（`VOICE_PROVIDER=mock`）；音频与 WS 均在浏览器内替身，不联网 | 完整交谈流程；打断与超时；暂停/恢复与 8 分钟上限模拟及超时重建；结束与 5000ms 远端确认/超时；断线人工重试；切后台/离页/销毁后音轨、AudioContext、WS、定时器释放；S7 无 Key/令牌/音频/正文泄漏 |
| 后端回归（已有） | `test_voice_bridge.py`（24 例）+ `test_voice_security.py`（17 例）+ `test_doubao_client.py`（22 例） | 双向转发、640 B 缓冲、mock 端到端、错误分类、关闭未确认、空闲超时、限流、Origin/令牌/日志安全、创建失败清理 |

关键场景验收要点与 §C.1—C.3 各门测试矩阵一致；**不得因合并交付门而减少测试覆盖**。

---

## F. 真实豆包 API 联调方案（本批次只制定方案，不执行）

1. **必须用户单独授权**：三个交付门全部通过 ChatGPT 复审后，仍须用户明确授权才能开始真实联调；本规划不授权任何真实 API 调用。
2. **用户本人操作或明确授权**：领取免费试用额度（T3.1 复核：100 万 token、有效期半年、需控制台点击【试用】主动领取，实际以控制台为准）；在本机 `.env` 配置 `DOUBAO_API_KEY` 与 `VOICE_PROVIDER=doubao`（不提交版本库、不发聊天/报告/公开仓库）；手机真机联调须 HTTPS（`wss://`），后端局域网访问须用户显式 `--host 0.0.0.0` 并配置 `VOICE_ALLOWED_ORIGINS` 与 `VOICE_SESSION_SECRET`；费用确认（T3.1 估算约 ¥0.21/分钟、10 分钟约 ¥2.11，估算非报价，以平台账单为准）。
3. **联调步骤**：先 ≤30 秒短会话验证 `session.create → session.created`、`X-Api-Key`/`X-Tt-Logid`、上行 16 kHz/640 B 与下行 `pcm_s16le` 24 kHz；核对真实下行字段名后固化 `bridge.py` 候选键；验证 `response.cancel → response.canceled`、`input_audio_mute/unmute.commit` 与暂停保活、`session.close → session.closed`（避免 `55000001 ContextCanceled`）；验证错误分类与 S7 日志；记录实际 token 消耗与费用，结束后恢复 `VOICE_PROVIDER=mock` 或移除真实 Key。
4. **风险**：真实联调产生费用；手机端权限、HTTPS、采样率、网络抖动与字段细节可能与 mock 不同；`45000003` 空闲释放与关闭顺序需实测；不得自动重试或静默重连以免费用放大。

---

## G. 交付与复审方式

### G.1 三个交付门的集中交付结构

沿用「私有代码仓 + 公开复审目录」双轨规则，**每门完成后集中提交一次完整证据并等待 ChatGPT 独立复审，通过后才能进入下一门；不得把三个门一次性全部编码完成后再交付**：

- 私有 `weolaoshi/memoir-web`（main）：每门一次清晰提交（含业务代码、测试与项目文档）。
- 公开 `weolaoshi/memoir-review-deliveries`：每门新建独立目录（如 `T3-batch-03-gate-1/`、`T3-batch-03-gate-2/`、`T3-batch-03-gate-3/`），不覆盖历史目录、不生成本地 ZIP；目录顶层含 `README.md`、`CHANGED_FILES.md`、实施/修订报告、`*.patch`、`*_COMMAND_OUTPUT.txt`、关键源码与测试。如 ChatGPT 访问 GitHub 受限，按既有经验直接将报告与补丁作为附件提交到对话。
- 每门报告包含：目标与范围、修改文件完整清单、逐文件修改内容与原因、实际命令与完整输出（不写「全部通过」而不附输出）、受保护路径 diff 核实、六项裁决在该门的落实记录、风险与未完成项、明确「未调用真实 API / 费用 0 元」。补丁以该门基线提交生成完整 `git diff`，并在干净基线副本上以 `git apply --check` / `git apply` 验证并说明验证方式。

### G.2 项目正式文档同步

| 文档 | 更新安排 |
|---|---|
| `docs/T3-BATCH-03-PLAN.md` | 本次 REVISION-02 已修订；后续每门完成后更新门状态（待复审/已通过），**不将未开始的门标记为已完成或已通过** |
| `docs/DECISIONS.md` | 本次已记录六项正式裁决与三个交付门组织方式；后续每门决策与复审结论追加 |
| `docs/TASKS.md` | 本次已新增 `T3-BATCH-03` 三个交付门条目（待复审/未开始）；后续按门推进状态 |
| `docs/CHANGELOG.md` | 本次追加规划修订条目；每门完成后追加实施条目 |
| `docs/API_SPEC.md` | **门一实施时同步修正 §5 空闲超时描述**（以 `bridge.py` 真实行为为准，不改后端业务代码）；本轮规划修订不修改该文件 |
| `docs/design/T1.3_CONVERSATION_INTERACTION_CONTRACT.md` | 门二/门三同步补写 §6.3/§7.4/§11 当前实现状态，清理过时描述；**不改写已确认规则与 Q1—Q14 决策** |

---

## H. 实施顺序总览

```
T3-BATCH-03-PLAN-REVISION-02（本轮：只读规划与决策修订）
        ↓ 复审通过 + 用户正式授权
交付门一：桥接与上行音频（原 03-1 + 03-2）+ API_SPEC.md 空闲超时文字修正
        ↓ ChatGPT 独立复审通过
交付门二：下行与完整交谈（原 03-3 + 03-4，含 VAD 两步打断与错误码归一）
        ↓ ChatGPT 独立复审通过
交付门三：会话生命周期与完整测试（原 03-5 + 03-6，含 8 分钟上限与 5000ms 超时）
        ↓ ChatGPT 独立复审通过 + 用户单独授权
（可选）真实豆包 API 短会话联调
```

---

## I. 本轮声明

1. 本轮只修订规划与必要的项目决策/任务文档，**未修改任何业务代码、测试代码、依赖或锁文件、运行配置**，未修改 GitHub 仓库可见性。
2. **未调用真实豆包 API，未配置或上传真实 API Key，未开通付费服务，未产生任何费用**。
3. **未开始交付门一、二、三的编码，未开始其他批次工作**；三个交付门均保持「未开始 / 待复审」。
4. 完成后立即停止，等待 ChatGPT 独立复审与用户正式授权。
