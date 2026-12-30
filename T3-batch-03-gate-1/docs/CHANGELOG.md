# CHANGELOG

## 阶段 3 T3-BATCH-03 交付门一：桥接与上行音频（待复审）- 2026-12-30
- 依据用户正式授权与 `docs/T3-BATCH-03-PLAN.md` §C.1 实施门一；**未开始门二/门三，未调用真实豆包 API、未配置真实 API Key、未开通付费服务、费用 0 元，默认 `VOICE_PROVIDER=mock`，未新增依赖，未改状态机/`ConversationController`/`BrowserVoiceAdapter`/后端 S1—S8 与豆包协议错误分类**。
- 新增 `frontend/src/api/http.ts::apiPost`（原生 fetch）；新增 `frontend/src/controllers/voice/`：`realtimeBridgeClient.ts`（令牌获取、WS 建连、首条 `session.start`、6 类上行、12 类下行解析基础、空闲超时 error+close 兼容、两类 `sessionId` 分离、幂等关闭）、`pcm-processor.worklet.ts`（AudioWorklet 重采样/mono/int16 小端/640 B 分帧纯逻辑与注册）、`audioWorklet.ts`（`?worker&url` 加载器）、`audioCapturePipeline.ts`（20 ms 单帧实时节奏派发、逐轨释放、并行异步失败清理 `startCaptureAndBridge`）。
- 新增 `frontend/tests/fixtures/bridge-gate1-contract.json`（前后端共享 6 类上行/12 类下行契约夹具）、`frontend/tests/realtime-bridge-client.spec.ts`、`frontend/tests/audio-capture-pipeline.spec.ts`、`backend/tests/test_voice_bridge_gate1_protocol.py`（跨语言协议集成测试）。
- 文档修正：`docs/API_SPEC.md` §5 空闲超时描述按 `bridge.py` 真实行为修正；`docs/T3-BATCH-03-PLAN.md` §0 第 3 项 `§D.6→§D.1`、§C.2 `§B.2.4→§B.2 第 4 项`，更新门一状态；同步 `docs/TASKS.md`、`docs/DECISIONS.md`。状态「待 ChatGPT 独立复审」，不自行宣布通过，不进入门二。

## 阶段 3 T3-BATCH-03-PLAN-REVISION-02 六项技术裁决与三交付门规划修订（待复审）- 2026-12-30
- 依据 ChatGPT 对 `T3-BATCH-03-PLAN` 正式作出的六项技术裁决和「原六个子任务合并为三个交付门」的组织决定，修订 `docs/T3-BATCH-03-PLAN.md`，同步 `docs/DECISIONS.md`、`docs/TASKS.md`、`docs/CHANGELOG.md`。代码基线仍为私有 `weolaoshi/memoir-web` `382eb11`。**本轮只修订规划与决策/任务文档；未修改任何业务代码、测试代码、依赖或锁文件、运行配置；未调用真实豆包 API、未配置或上传真实 API Key、未开通付费服务、费用 0 元；未开始交付门一/二/三编码。**
- 六项裁决落档：①空闲超时以 `bridge.py` 真实行为为准（`error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` + WS close，不保证 `session.closed`），门一同步修正 `docs/API_SPEC.md` §5 且不改后端业务行为，前端兼容 `error` 与 close；②前端错误码以服务端 `category` 优先归一（`fatal → FATAL_FAILURE`、`recoverable`/`reconnect → RECOVERABLE_FAILURE`），复用现有 `CONVERSATION_ERROR_CODES` 与通俗中文文案，不向老人展示技术码、不改状态机状态/事件定义；③两类 `sessionId` 分离（`bridgeSessionId` = `vs_` 令牌绑定 ID、`upstreamSessionId` = `session.created.sessionId` 豆包上游 ID）；④暂停/恢复短暂停留原会话，停采集+停播+`session.pause`，恢复重新获取麦克风+`session.resume`，可配置 8 分钟保守上限（产品策略，非豆包官方精确失效时间，不假定 mute/unmute 无限期保活，暂停期间不持续录音），超限恢复重建令牌/WS/上游会话；⑤不改 `ConversationCloseTask` 全局默认 3000ms，仅 `ConversationView` 显式传 `remoteCloseTimeoutMs = 5000`，正常结束必须等真实 `session.closed`，超时如实 `remote_timeout`，不伪造确认与 `CLOSED`；⑥Q11 采用本地 VAD 连续帧/时长阈值及时触发 + 上游 `response.canceled` 确认的两步打断，第一步停播清队列派发 `USER_INTERRUPTED` 并发 `response.cancel`，收到 `response.canceled` 才派发 `INTERRUPT_CONFIRMED` 回 `listening`，超时如实进入可恢复错误，明确采集/转写归属（上行只取麦克风、转写只认服务端 `transcript.*`、打断期间迟到 `assistant.audio.delta` 丢弃）。
- 其他约束保留：`assistant.text.delta` 无稳定 `itemId`/`responseId`，MVP 串行单缓冲不扩展后端协议；上行 16 kHz/mono/int16 小端/20 ms 640 B 且按实时节奏发送、每个 `audio.append` 解码后 ≤640 B；下行 24 kHz `pcm_s16le`；默认 `VOICE_PROVIDER=mock`；保留 T3.1 新版协议、错误分类与 S1—S8，不改状态机、既有控制器转换规则与安全边界。风险清单已将六项已裁决事项移出「待 ChatGPT 决定」。
- 三个交付门（原六项子任务技术内容不删减）：门一「桥接与上行音频」= 原 `03-1 + 03-2`；门二「下行与完整交谈」= 原 `03-3 + 03-4`；门三「会话生命周期与完整测试」= 原 `03-5 + 03-6`。每门内完成全部必要测试、集中提交一次完整证据并等 ChatGPT 独立复审通过后才进入下一门，不得一次性全部编码后交付。真实豆包联调仍需用户单独授权，领取免费额度、配置 Key、切换 `VOICE_PROVIDER=doubao`、费用确认由用户本人操作或明确授权。
- 状态：**待 ChatGPT 独立复审与用户正式授权**；未将任何未开始的交付门标记为已完成或已通过，不自行开始交付门一。

## 阶段 3 T3-batch-02-REVISION-01 豆包客户端创建失败时的连接清理修复（待复审）- 2026-12-30
- 依据 ChatGPT 对 `T3-batch-02` 的独立复审阻断问题：`DoubaoRealtimeClient.open()` 在 `session.created` 缺有效 session ID 与 `session.create` 阶段收到 `session.closed` 时抛 `DoubaoClientError` 但未清理 WebSocket。本轮**只修复该创建失败连接清理问题**；唯一修改源码 `backend/app/services/voice/doubao_client.py`，不改 `doubao_protocol.py` / `classify_error()` / 状态机 / `ConversationController` / `BrowserVoiceAdapter` / `session_auth.py` / S1—S8、不调用真实豆包 API、费用 0 元、未开始批次三。
- 修复：拆出 `_create_session()` 承载原创建阶段事件处理；`open()` 对 `DoubaoClientError` / 超时 / `ProtocolError` / `ConnectionClosed` / 未预期异常统一执行 `_abort_quietly()`（调用幂等 `abort()` 并防止清理异常覆盖原始创建异常）后按原规则抛出或映射错误码；保留原始异常类型与错误码、不发送 `session.close`、不伪造 `session.closed`，不影响正常创建与 `close_gracefully()`。
- 测试：`backend/tests/test_doubao_client.py` 仅新增 11 例（A 缺 session ID / B 创建阶段 `session.closed` / C 发送失败、服务端错误分类 3 例、协议错误、超时、未预期接收异常、清理异常不覆盖原始异常 / D 正常创建回归），既有 11 例零改动；修复前基线 4 个针对性新测试失败、修复后全通过；客户端 **22 passed**、后端全量 **93 passed**（连续 2 次稳定）、`git diff --check` 0；确认所有创建失败路径客户端已清理且服务端观察到连接关闭。
- 文档与交付：新增 `docs/reports/REVIEW_REPORT_T3_BATCH_02_REVISION_01_2026-12-30.md`、`docs/reports/T3_BATCH_02_REVISION_01_COMMAND_OUTPUT.txt`、`docs/reports/T3_BATCH_02_REVISION_01_CODE_DIFF.patch`，更新 `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`；代码提交私有 `weolaoshi/memoir-web`，复审材料推送到公开 `weolaoshi/memoir-review-deliveries` 的 `T3-batch-02-revision-01/`（不覆盖 `T3-batch-02/`，不生成本地 ZIP）。状态「待 ChatGPT 独立复审」；不自行宣布通过，不开始批次三。

## 阶段 3 T3 批次二 真实通信链路（合并原 T3.2 + T3.3）（待复审）- 2026-12-30
- 依据「路线 A｜批次二正式开发指令」（T3.1 与 T3.1-REVISION-02 已正式通过）。**未调用真实豆包 API、未产生费用（0 元）、未开通/购买任何服务、未上传 API Key、未修改状态机/`ConversationController`/`BrowserVoiceAdapter`、未新增第三方依赖、未开始批次三。**
- 后端豆包 WebSocket 客户端（新增 `backend/app/services/voice/doubao_client.py`）：`websockets` 连接（`X-Api-Key` + `X-Tt-Logid`）、`session.create`（`model=1.2.6.1`、`pcm/16000`、`pcm_s16le/24000`）→ 等 `session.created`、上行 `input_audio_buffer.append / response.cancel / input_audio_mute.commit / input_audio_unmute.commit`、下行事件读取、`close_gracefully()` 严格 `session.close → session.closed → 断开`（仅收到 `session.closed` 才确认；超时/先断不伪造）、`classify_doubao_error()` 直接调用 T3.1-REVISION-02 的 `classify_error()`（规则未改）、下行字段候选键兼容读取（`delta/text`、`transcript/text`、`item_id/itemId/item.id`、`error.code/message` 或顶层）。
- 浏览器↔后端 WebSocket 桥接（新增 `backend/app/api/voice.py`、`backend/app/services/voice/bridge.py`）：`POST /api/v1/voice/session-token` 签发令牌；`WS /api/v1/voice/realtime` 握手前 Origin 白名单与并发连接数校验；首条消息 `session.start{requestId, token, sessionId}` 授权；双向转发（浏览器 `audio.append / response.cancel / session.pause / session.resume / session.end` → 豆包事件；豆包 `transcription.* / response.output_text.* / response.output_audio.* / response.canceled / session.closed / error` → 桥接消息）；关闭码 1000/1008/1009/1011/1013/4401/4429 与错误码 `VOICE_*`；正常结束、关闭未确认、上游主动 `session.closed`、浏览器异常断开兜底、上游错误、空闲超时等生命周期处理；不自动重试、不静默重连。
- 短期会话授权（新增 `backend/app/services/voice/session_auth.py`）：HMAC-SHA256 令牌 `v1.<payload>.<sig>`，`exp`（默认 120s）、`max_uses`（默认 1 一次性）、`sid` 会话绑定、`org` 来源绑定；锁内一次性消耗；`VOICE_SESSION_SECRET` 留空时进程内随机；令牌仅通过首条 WS 消息传输（不进 URL/日志），不含豆包密钥。
- S1—S8 实现（新增 `backend/app/services/voice/limiters.py`、`backend/app/core/config.py` 语音配置、`backend/app/main.py` 挂载 `voice_runtime` 与路由）：S1/S2 Origin 白名单在端点内显式校验（`accept` 之前，`*` fail closed，不依赖 `CORSMiddleware`）；S3 默认监听 `127.0.0.1`（`.env.example` 与报告写明）；S4 HTTPS→`wss://` 契约；S5 见上；S6 消息 UTF-8 字节上限 16384、全局连接 8、令牌桶 100 条/秒突发 200、令牌签发 20/分/IP、认证失败 10/分/IP；S7 日志仅事件类型/字节数/错误码/logid/session id，`websockets` 库日志提升至 WARNING；S8 `SecretStr` 密钥仅后端，`X-Api-Key` 仅发往豆包，响应/桥接消息/前端源码与构建产物无 Key。
- Mock 模式（新增 `backend/app/services/voice/mock_doubao.py`）：默认 `VOICE_PROVIDER=mock`（进程内模拟、不联网不产生费用，文案标注「模拟」）；真实豆包须显式 `VOICE_PROVIDER=doubao` 且配置 `DOUBAO_API_KEY`。
- 前端与配置：`frontend/src/types/voice-bridge.ts` 为 `session.start` 补 `token`/`sessionId` 并新增令牌响应类型（仅类型/注释）；`frontend/vite.config.ts` `/api` 代理补 `ws: true`；`.env.example` 新增语音配置与监听范围说明；`backend/requirements.txt` 锁定已在 `.venv` 中的 `websockets==17.4`。
- 附带修复：`backend/alembic/env.py` `fileConfig(..., disable_existing_loggers=False)`，避免同进程迁移后 `app.*` 日志器被禁用（语音桥接诊断日志丢失）。
- 测试：新增 `backend/tests/mock_doubao_server.py`（本地回环 mock WS 服务器）、`test_doubao_client.py`（11 例）、`test_voice_bridge.py`（24 例）、`test_voice_security.py`（17 例）；后端全量 **82 passed**（既有 30 例回归通过，连续 4 次稳定）；前端 `vue-tsc --noEmit` 0、Vitest 9 文件 146 例、`vite build` 通过；未跑 Playwright。
- 文档与交付：新增 `docs/reports/REVIEW_REPORT_T3_BATCH_02_2026-12-30.md`、`docs/reports/T3_BATCH_02_COMMAND_OUTPUT.txt`、`docs/reports/T3_BATCH_02_CODE_DIFF.patch`；同步更新 `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`、`docs/API_SPEC.md`；推送到 GitHub 公开仓库 `weolaoshi/memoir-review-deliveries` 的 `T3-batch-02/` 目录（不生成本地 ZIP）；代码提交私有 `weolaoshi/memoir-web`。状态「待 ChatGPT 独立复审」；不自行宣布通过，不开始批次三。

## 阶段 3 T3.1-REVISION-02 错误分类逻辑最终修正（待复审）- 2026-12-30
- 依据 ChatGPT 独立读取 `T3.1-revision-01` 后的复审结论「需再修订」，唯一阻断问题：`classify_error()` 存在关键词跨错误码误判与 4xx 优先级错误。本轮**只修正错误分类、补充反向测试、清理旧文档摘要**；**未开始 T3.2；未修改前端、状态机、`ConversationController`、`BrowserVoiceAdapter`；未修改费用、免费额度与已通过的 S1—S8 安全要求；未新增依赖；本轮费用 0 元。**
- 代码（唯一修改源码 `backend/app/services/voice/doubao_protocol.py`）：`classify_error()` 改为严格顺序——① `45000003` → `recoverable`；② 已知 4xx（`40000000 <= code < 50000000`）→ `fatal`（**优先级高于所有 message 关键词**）；③ 仅 `code == 55000001` 检查 `InvalidSpeaker` → `fatal`、`ContextCanceled` → `reconnect`、`ExceededConcurrentDurationLimit` → `recoverable`、其他 → `reconnect`；④ 仅 `code == 50000000` 检查 `found unknown escape character`（大小写不敏感）→ `fatal`、其他 → `reconnect`；⑤ 其他已知 5xx → `reconnect`；⑥ 无错误码或未知 → `recoverable`。明确：无错误码不凭关键词分类；不匹配的关键词不生效（`50000000`+`InvalidSpeaker` → reconnect、`55000001`+`unknown escape` → reconnect）；保留不自动重试、不静默重连，老人每次点击「重试」只触发一次重建。
- 测试（`backend/tests/test_doubao_protocol.py`）：新增 5 组反向测试（A 正确组合 / B 错误码与关键词不匹配 / C 4xx 优先级 / D 无错误码 / E 原有正常分类）；REVISION-01 的 `test_classify_error_keywords_do_not_depend_on_code_only` 因与最终规则冲突，改名为 `test_classify_error_keywords_require_matching_code` 并将「无错误码按关键词分类」的 4 条断言改为 `recoverable`（原因见报告 §0.4），其余断言保留；未删除任何测试、未放宽其他断言。协议测试 22 → **27 passed**（0.23s）；后端全量 25 → **30 passed**（1.95s）；前端未改未重跑。
- 文档清理：报告新增 §0.4 修订记录；§5.2 旧摘要「4xx 致命 / 5xx 重连 / 45000003 可恢复 / 未知可恢复」改为准确反映最终规则的说明；§1.2/§10.1 规则描述收紧；§14/§15 更新；**§4 费用与免费额度、§11.1/§13 的 S1—S8 安全要求未改动**；同步更新 `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md` 并对旧摘要补更正说明。
- 交付：新增 `docs/reports/T3.1_REVISION_02_COMMAND_OUTPUT.txt`、`docs/reports/T3.1_REVISION_02_CODE_DIFF.patch`；按新交付规则推送到 GitHub 公开仓库 `weolaoshi/memoir-review-deliveries` 的独立目录 `T3.1-revision-02/`（不覆盖 `T3.1-review/` 与 `T3.1-revision-01/`，不生成本地 ZIP）；代码提交私有 `weolaoshi/memoir-web`。状态「待 ChatGPT 复审」；不自行宣布通过，不开始 T3.2。

## 阶段 3 T3.1-REVISION-01 独立复审意见修订（待复审）- 2026-12-30
- 依据 ChatGPT 对 `T3.1-review` 的独立复审意见（整体技术路线通过；三项修正 + 补充 T3.2 安全要求）。**只修订该四项，不重做 T3.1；未修改状态机（11 状态 / 17 事件）、`ConversationController`、`BrowserVoiceAdapter`、`ConversationCloseTask`、交谈页、消息组件、路由、文案、`frontend/**` 任何文件、`requirements.txt`、`.env.example`、设计契约；未新增依赖；未开始 T3.2；本轮费用 0 元。**
- 错误码分类（唯一修改源码 `backend/app/services/voice/doubao_protocol.py`）：`classify_error()` 改为「错误码 + message 关键词」组合判断——`42000020` → `fatal`；`55000001` + `ClientError:InvalidSpeaker` → **`fatal`**（检查音色配置与账号音色权限）；`50000000` + `found unknown escape character` → **`fatal`**（检查提示词内容，大小写不敏感）；`55000001` + `ContextCanceled` → `reconnect`（修正关闭顺序）；`55000001` + `ExceededConcurrentDurationLimit` → **`recoverable`**（账号配额限制，自动重连无意义）；其余 4xx → `fatal`；其余 5xx（无上述关键词的 50000000/55000001 及 50700000/52000022/52000035）→ `reconnect`；`45000003` → `recoverable`；未知 → `recoverable`。新增常量 `ERROR_INVALID_SPEAKER_KEYWORD`、`ERROR_UNKNOWN_ESCAPE_KEYWORD`。明确：分类只表达处置语义，**不自动无限重试、不静默重连**（Q8），`reconnect`/`recoverable` 均由老人点击「重试」触发一次重建，`fatal` 不提供重试。（**2026-12-30 T3.1-REVISION-02 更正**：上述 REVISION-01 实现存在关键词跨错误码误判与 4xx 优先级错误；最终规则为「错误码优先、关键词只在 `55000001`/`50000000` 专属分支生效、无错误码不凭关键词分类」，以本文件顶部 REVISION-02 条目为准。）
- 免费试用额度更正（报告 §3、§4.1）：按官方《计费概述》`billing-overview`（2026-12-30 复核）——豆包端到端实时语音大模型 **100 万 token（不区分输入输出）免费试用额度、有效期半年、需在控制台点击【试用】主动领取**；「试用额度在额度用尽、试用到期或服务开通为正式版后失效」；实际领取资格、可用余额、适用范围以控制台领取页为准；正式版与试用版计费状态不同；**不得建议为测试直接开通正式付费版；不得购买资源包**（除用户单独授权；计费概述表中该模型预付费资源包列为「不支持」）。如实更正原报告「页面未列出具体免费额度数值」的表述。
- 费用估算更正（报告 §4.2）：**语音识别返回的文字属于输出 Token**，原按「输入-文本」单价计算有误，改为「输出-文本」80 元/百万 token。10 分钟会话示例（老人说话 5 分钟、AI 说话 4 分钟、老人转写约 750 token、AI 回复文字约 1200 token）：输入音频 1,875 token × 80 = **¥0.150**；输出音频 6,000 token × 300 = **¥1.800**；AI 回复文字 1,200 token × 80 = **¥0.096**；语音识别返回文字 750 token × 80 = **¥0.060**；**合计约 ¥2.11 / 10 分钟（≈¥0.21/分钟）**。估算非报价；系统提示词与上下文也可能产生 token 费用；实际折算与账单以平台为准；免费额度抵扣范围与余额以控制台为准。
- T3.2 安全验收要求（报告 §11.1 与 §13 风险 12—15，**本轮只写入计划，不实现**）：S1 WebSocket 必须实施 Origin 白名单校验；S2 不得认为 FastAPI CORS 中间件自动保护了 WebSocket；S3 本地开发限制后端监听范围（默认 `127.0.0.1`）；S4 HTTPS 前端须通过 `wss://` 连接；S5 后端暴露到局域网或公网必须设计适当的短期会话授权；S6 限制单连接消息大小、连接数量与异常频率；S7 不记录 API Key、音频内容和老人转写正文；S8 API Key 始终只存在于后端。
- 测试：`backend/tests/test_doubao_protocol.py` 新增 6 例（InvalidSpeaker→fatal、unknown escape character→fatal 含大小写、ContextCanceled→reconnect、ExceededConcurrentDurationLimit→recoverable、普通 5xx→reconnect、错误码与关键词组合判断含无错误码/无关 message/4xx 优先/未知），既有 16 例保留（仅将并发超限断言由 reconnect 更正为 recoverable）。后端协议测试 16 → **22 passed**（0.22s）；后端全量 19 → **25 passed**（2.07s）。前端本轮零改动，未重复运行类型检查/单测（上一轮 0 errors / 9 文件 146 例仍有效）；未运行 Playwright 与构建。
- 文档与交付：报告 `docs/reports/REVIEW_REPORT_T3.1_2026-12-30.md` 新增 §0 修订记录并更正 §1.1/§1.2/§3/§4.1/§4.2/§10.1/§12/§13/§14/§15；新增 `docs/reports/T3.1_REVISION_01_COMMAND_OUTPUT.txt`；同步更新 `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`；按 2026-12-30 新交付规则（用户同意「本地不用留 ZIP」）推送到 GitHub 公开仓库 `weolaoshi/memoir-review-deliveries` 的 `T3.1-revision-01/` 目录（不覆盖 `T3.1-review/`，不生成本地 ZIP）；代码提交私有仓库 `weolaoshi/memoir-web`。状态「待 ChatGPT 复审」；不自行宣布通过，不开始 T3.2。

## 阶段 3 T3.1 豆包全双工实时语音接入技术核实与实施准备（待复审）- 2026-12-30
- 依据 T3.1 任务书，只做官方文档核实、方案设计与**不产生费用**的准备；**未调用任何真实豆包 API、未申请/开通/购买任何收费服务、未消耗额度（本轮费用 0 元）；未把任何 API Key 写入前端/代码/GitHub/报告/聊天；未修改任何已审核的状态机、控制器、适配器、页面、组件、路由；未新增依赖**。
- 官方核实（三项指定 URL 及关联计费/开通/模型页）：推荐接口为豆包实时语音模型 3.0（Seeduplex）实时对话协议 `wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue`，`session.model` 固定 `1.2.6.1`；鉴权为新版 `X-Api-Key`（控制台 > API Key 管理，仅后端保存），响应头 `X-Tt-Logid`；旧版三头鉴权与旧版 O2.0 二进制协议（`1.2.1.1`/`2.2.0.0`、StartSession/FinishSession）明确不得直接沿用；备选 Doubao-Seed-Realtime-1.0（`1.3.0.0`，0.2 元/分钟语音）本轮不选。
- 协议核实：纯 JSON 文本帧一帧一事件、音频 Base64；上行 PCM 单声道 16 kHz int16 小端、20 ms 640 字节按实时节奏发送；下行 `pcm_s16le` 24 kHz（默认 `ogg_opus`）；`voice` 必选（示例 `zh_female_vv_jupiter_bigtts`）、`speed`/`loudness` ∈ [−50,100]；上行 `session.create/update/close`、`input_audio_buffer.append/commit`、`input_audio_mute/unmute.commit`、`conversation.item.create`、`response.cancel`；下行 `session.created/updated/closed`、`conversation.item.input_audio_transcription.started/delta/completed/failed`、`response.output_text.delta/done`、`response.output_audio.started/delta/done`、`response.done/canceled`、`conversation.item.added/retrieved/deleted`、`error`；关闭须 `session.close` 收到 `session.closed` 再断 WS（否则 `ContextCanceled` `55000001`）；暂停发 `input_audio_mute.commit`、恢复发 `input_audio_unmute.commit`；10 分钟无交互服务端释放（`45000003`）。
- 错误、限流与计费：`42000020` 配置参数 4xx fatal 不重试；`45000003` 可恢复；`50000000`/`55000001`/`50700000`/`52000022`/`52000035` 5xx 统一重连；未知可恢复；Seeduplex QPM 60 / TPM 100000；按 token 单价输入文本 10、输入音频 80、输入文本 cached 5、输入音频 cached 5、输出文本 80、输出音频 300 元/百万 token（1 秒输入≈6.25 token、1 秒输出≈25 token），10 分钟会话估算约 2.06 元（≈0.21 元/分钟，估算非报价，免费额度数值未公开）。（**2026-12-30 T3.1-REVISION-01 更正**：`55000001`/`50000000` 须按错误码 + message 关键词组合分类，`InvalidSpeaker`、`found unknown escape character` 为 fatal，`ExceededConcurrentDurationLimit` 为 recoverable；免费试用额度官方已列明 100 万 token / 半年 / 控制台【试用】领取；10 分钟会话估算更正为约 ¥2.11，识别返回文字属输出 Token。以本文件顶部 T3.1-REVISION-01 条目为准。）
- 工程核对：状态机（11 状态 / 17 事件）与 `ConversationController` 完全复用、`BrowserVoiceAdapter` 麦克风生命周期与异步 token 复用、T1.3.4 消息组件复用；`frontend/vite.config.ts` `/api` 代理**缺 `ws: true`（T3.2 必须补）**；后端 `.venv` 已有 `websockets` 但 `requirements.txt` 未显式列出（T3.2 锁定）。
- 推荐架构：后端代理（密钥只在后端，`DOUBAO_API_KEY` 从本机 `.env` 读取）+ 浏览器 WebSocket JSON 桥接 `/api/v1/voice/realtime` + 后端 `websockets` 直连豆包；浏览器采集 AudioWorklet 48k→16k 重采样 + Int16 + 640 B 20 ms 帧，播放 `AudioContext(24000)` 队列与立即停播；打断沿用两步语义（`USER_INTERRUPTED` 本地停播 → `response.cancel` 收 `response.canceled` 后 `INTERRUPT_CONFIRMED` 回 `listening`）；不静默重连、不重放、关闭四态不变。
- 不产生费用的准备：新增 `backend/app/services/__init__.py`、`backend/app/services/voice/__init__.py`、`backend/app/services/voice/doubao_protocol.py`（协议常量、事件构造/解析、`PcmFrameSplitter`、`classify_error`，纯离线）、`backend/tests/test_doubao_protocol.py`（16 例离线测试）、`frontend/src/types/voice-bridge.ts`（桥接类型与音频常量，仅类型/常量）；修改 `.env.example`（豆包占位改为新版 `DOUBAO_API_KEY`/`DOUBAO_MODEL`/`DOUBAO_VOICE` 注释，未生效、无真实密钥）。
- 验证：后端 `pytest tests\test_doubao_protocol.py -q` 16 passed（0.24s）；后端全量 `pytest -q` 19 passed（2.54s）；前端 `vue-tsc --noEmit` 0；Vitest 9 文件 146 例通过；未运行 Playwright（未改前端运行时行为）。
- 文档与交付：新增报告 `docs/reports/REVIEW_REPORT_T3.1_2026-12-30.md`（15 节，含 T3.2-1—T3.2-6 实施计划、用户账号操作、11 条风险、实际命令输出）；同步更新 `docs/TASKS.md`、`docs/DECISIONS.md`；交付 ZIP `docs/reports/deliverables/T3.1-review_FOR_CHATGPT.zip`。GitHub `T3.1-review/` 目录上传按用户 2026-12-30 指示暂缓。状态「待 ChatGPT 复审」；不自行宣布通过，不开始 T3.2 或其他开发任务。

## 阶段 1 T1.3.4-REVISION-01 移除生产环境中的测试夹具路由（待复审）- 2026-12-30
- 依据 ChatGPT 对 T1.3.4 的独立复审意见，仅修订测试夹具路由的注册位置；**不修改正式交谈页功能、消息展示组件、状态机（11 状态 / 17 事件）、麦克风适配器、控制器、底部操作方案；不新增任何依赖；不删除或削弱 T1.3.4 原有单元测试与 Playwright 测试**。
- 修订前：`frontend/src/router/index.ts` 将 `/__t134__/conversation-messages` 直接放入 `createRouter({ routes: [...] })` 的正式路由数组（虽无导航入口，但会被打包进生产构建，与原报告「测试夹具不进入生产构建产物」的声明不一致）。
- 修订后：正式 `routes` 数组仅含 4 条生产路由；测试夹具路由改由 `if (import.meta.env.DEV) { routes.push(...) }` 条件注册。Vite 生产构建静态替换 `import.meta.env.DEV` 为 `false`，该分支连同夹具页动态 import 一并被 tree-shake，生产构建产物中不存在该路由与夹具组件。
- 验证：`vue-tsc --noEmit` 0 errors；Vitest 9 文件 146 例通过；`vite build` 通过（77 modules，1.59s，较修订前 80 modules 少 3 个模块）；Playwright 5 文件 × 3 视口 108 例通过（4.4m，含 `e2e/t134.spec.ts` 在 dev 环境下访问夹具页的 18 例）。
- 生产环境实测：扫描 `frontend/dist/` 全部 15 个文件，`__t134__`、`t134-messages-fixture`、`T1.3.4 测试夹具`、`ConversationMessagesFixtureView`、`fixture__button`、`fixture__transcript`、夹具长文本均为 0 命中；`vite preview` 真实 Chromium 访问 `/__t134__/conversation-messages` 返回空白页（0 条消息项、无夹具按钮），访问 `/conversation` 正常（`data-status="ready"`、对话区空白、0 条消息项）。
- 如实更正：`docs/reports/REVIEW_REPORT_T1.3.4_2026-12-29.md` 中「正式路由表不包含该路径」的初版表述与实际代码不符，已在原报告修订记录中如实更正；原始交付 `T1.3.4-review/` 与初版 ZIP 保留未覆盖。新增修订报告 `docs/reports/REVIEW_REPORT_T1.3.4_REVISION_01_2026-12-30.md`、修订 ZIP `docs/reports/deliverables/T1.3.4-revision-01_FOR_CHATGPT.zip` 与 GitHub 新目录 `T1.3.4-revision-01/`。状态「待 ChatGPT 复审」，不自行宣布通过，不开始其他开发任务。

## 阶段 1 T1.3.4 交谈页文字展示基础能力（待复审）- 2026-12-29
- 依据 ChatGPT 正式授权的 T1.3.4 任务书实现「文字展示基础能力」；**未修改状态机（11 状态 / 17 事件）、未修改 `ConversationController` 与 `BrowserVoiceAdapter`、未接豆包/后端语音代理、未做语音识别/音频播放/VAD/实时双工、未做消息持久化、未加登录账号、未新增运行时依赖**。
- 与原有 T1.3.4 条目核对：**无冲突**。新任务书是原条目（「老人文字、AI 文字、时间顺序、滚动、识别不确定标注、来源关联；由真实转写驱动」）的**基础能力子集**，未否定原条目；识别不确定标注与来源关联留待后续轮次。
- 新增 `frontend/src/types/conversation-message.ts`：`ConversationSpeaker`（`'elder' | 'assistant'`）、`ConversationMessage`（稳定 `id` + `speaker` + `text` + 可选 `createdAt`）、`ConversationMessageSource`（`getMessages()`，为后续真实数据源预留）、`CONVERSATION_SPEAKER_LABELS`（我 / 小助手）。不生成转写、不改写原始文字。
- 改造 `frontend/src/components/ConversationTranscriptBlock.vue`：新增 `data-speaker`；正文 `white-space: pre-wrap`（保留多段换行）、`overflow-wrap: anywhere` + `word-break: break-word`（长文本不溢出屏幕）。
- 新增 `frontend/src/components/ConversationMessages.vue`：按传入顺序渲染 `<ol>` 列表；老人消息靠左（白底 + 边框）、AI 消息靠右（浅绿底），颜色 + 位置 + 说话人标签三重区分；容器 `overflow-y: auto` 独立滚动 + `overscroll-behavior: contain`；**仅当用户位于底部时自动跟随新消息**（滚动监听 + 24px 容差），上滑查看历史时不被打断。
- `frontend/src/views/elder/ConversationView.vue`：新增可选 `messages` prop（**仅测试可注入；生产页面不传**），对话区渲染 `<ConversationMessages>`；`messages` 缺省时为空数组，对话区保持空白，**不伪造用户讲述内容、不伪造 AI 回复、不放入演示性质的虚构对话**；`.conversation__transcript` 改为 flex 列容器，底部操作位置与可点击性不受影响。
- 测试夹具（仅测试路径）：新增 `frontend/src/views/test/ConversationMessagesFixtureView.vue` 与路由 `/__t134__/conversation-messages`，用于在「有消息」前提下验证排序、视觉区分、长文本换行、滚动与自动跟随、不遮挡底部操作；正式页面无任何入口。（**2026-12-30 更正**：初版将该路由直接加入正式路由数组，因而会被打包进生产构建；已由 T1.3.4-REVISION-01 改为仅 `import.meta.env.DEV` 下注册，生产构建不注册、不打包。）
- 测试：新增 `frontend/tests/conversation-messages.spec.ts` 6 例；`frontend/tests/conversation-page.spec.ts` 20 → 22 例；`frontend/tests/pages.spec.ts` 补断言；新增 `frontend/e2e/t134.spec.ts` 6 例 × 3 视口 = 18 例；既有 `e2e/t13.spec.ts` 与 `e2e/t11-metrics.spec.ts` 的 `transcriptChildCount === 0` 改为 `transcriptMessageCount === 0` + `transcriptBlockCount === 0`（语义不放宽）。未删除既有测试、未放宽既有断言。
- 验证：`vue-tsc --noEmit` 0；Vitest 9 文件 146 例通过（138 既有 + 8 新增）；`vite build` 通过（80 modules，2.03s）；Playwright 5 文件 × 3 视口 108 例通过（4.0m）。新截图在 `docs/reports/screenshots/T1.3.4/`（6 张），未覆盖 T1.3.3 / T1.3.2 / T1.1_REVISION。
- 文档与交付：设计契约升级 v1.7（§13.4 补充本轮实现范围与后续待办），同步更新 `DECISIONS.md`、`TASKS.md`；新增报告 `docs/reports/REVIEW_REPORT_T1.3.4_2026-12-29.md` 与交付目录 `T1.3.4-review/`。状态「待 ChatGPT 复审」；不自行宣布通过，不开始 T1.3.5。

## 阶段 1 T1.3.3-3 麦克风异步授权生命周期缺陷修订（待复审）- 2026-12-29
- 依据 ChatGPT 对 T1.3.3 的复审意见，仅修订异步授权生命周期缺陷：`getUserMedia` 尚未返回时暂停/结束/离开页面/切后台/销毁控制器/新连接会使旧请求失效；不扩展功能、不修改状态机（11 状态 / 17 事件）、不改 UI 文案与方案 A 底部操作、不新增依赖、不接豆包、不上传/识别/播放、不开始 T1.3.4。
- `BrowserVoiceAdapter.ts`：新增 `connectRequestToken` 请求标识（每次 `connect()` 独立 token）；`pauseCapture()` / `releaseLocalResources()` 递增 token 使旧请求失效；旧请求迟到成功时立即停止返回流全部音轨（`stopTracksBestEffort` 逐轨容错，某条 `stop()` 抛错仍继续停止其余音轨）并以 `StaleConnectError` 拒绝，不写回 `stream`/`tracks`、不覆盖当前状态、不重新打开麦克风或恢复采集；旧请求迟到失败同样以 `StaleConnectError` 拒绝、不产生错误事件；并发 `connect()` 旧请求不得覆盖新请求；新增 `invalidatePendingRequests()` 仅使在途请求失效、不触碰已持有音轨。
- `ConversationController.ts`：`start`/`resume`/`retryRecovery` 各有独立操作标识（`connectAttemptToken`）；`pause()` / `handleVisibilityChange(true)` / `end()` / `leavePage()` / `dispose()` 使旧操作失效；`beginConnect()` 前通知适配器失效旧在途请求；只有当前有效操作才能派发 `CONNECTED` 或连接失败事件；已结束/已销毁会话不被迟到回调改变状态；暂停后立即恢复时旧请求不干扰新请求。未改变 `ConversationAdapter` 接口签名与状态机。
- 测试：`browser-voice-adapter.spec.ts` 18 → 31 例（新增 13 例 Deferred Promise 时序：正常异步授权、授权未返回时暂停/结束/离开页面/切后台/销毁、暂停后立即恢复逆序返回、恢复后再暂停逆序返回、两次并发 `connect()` 逆序返回、旧请求迟到失败（新连接中/已暂停）、迟到成功遇 `stop()` 抛错仍停其余音轨、失效后重复暂停/释放幂等）；`conversation-controller.spec.ts` 39 → 44 例（新增 5 例：重试被切后台/结束/销毁/暂停失效后迟到成功与失败均被丢弃、开始连接在途时结束、两次连接逆序返回只有当前操作派发 `CONNECTED`）。未删除既有测试、未放宽断言。
- 验证：`npm.cmd run type-check` 0；Vitest 8 文件 138 用例通过（49.99s）；Playwright 4 文件 × 3 视口 90 用例通过（3.6m）；`npm.cmd run build` 通过（70 modules，1.63s）。四项全部通过。
- 文档与交付：设计契约升级 v1.6（修订记录、§8.4、§9.3、§10.1、§10.2、§11、§12 #23、§13.3），同步更新 `DECISIONS.md`、`TASKS.md`；新增报告 `docs/reports/REVIEW_REPORT_T1.3.3_REVISION_2026-12-29.md`、修订 ZIP `docs/reports/deliverables/T1.3.3_REVISION_ASYNC_MIC_LIFECYCLE_FOR_CHATGPT.zip` 与修订版审核材料 `docs/reports/T1.3.3_REVISION_CHATGPT_CODE_REVIEW.md`。状态「待 ChatGPT 复审」；未自行宣布通过。

## 阶段 1 T1.3.3-1 浏览器真实麦克风适配器（待复审）- 2026-12-29
- 依据正式授权，仅实现浏览器本地麦克风权限、采集与音轨释放生命周期；不接豆包、不上传/保存音频、不识别、不播放 AI 语音、不改状态机/控制器/关闭任务、不新增运行依赖、不改后端/数据库。
- 新增 `frontend/src/controllers/conversation/BrowserVoiceAdapter.ts` 并在 `index.ts` 导出；`ConversationView.vue` 生产默认适配器切换为 `createBrowserVoiceAdapter()`；`unavailableAdapter.ts` 保留作历史/测试对照。
- 权限与采集：点击「开始讲述」（或恢复/重试）才调用 `getUserMedia({ audio: true })`；权限阶段 `connecting` + 辅助提示；真正返回音轨后才进入 `listening`；不重复创建流，空音轨流记 `MIC_CAPTURE_FAILED`。
- 错误映射：`MIC_PERMISSION_DENIED`、`MIC_NOT_FOUND`、`MIC_BUSY`、`MIC_CAPTURE_FAILED`、`MIC_UNSUPPORTED`、`INSECURE_CONTEXT`、`MIC_UNKNOWN_ERROR`（保留 `DOMException.name: message` 诊断，不猜测为网络错误）。
- 音轨释放：暂停/切后台/结束/离开页面停止全部 `MediaStreamTrack` 并清空流引用；恢复重新获取新音轨；`track.stop()` 异常如实抛出并由 `ConversationCloseTask` 记 `local_release_failed`，不伪造成功；T1.3.2-5 远端关闭四结果不回归。
- 测试与配置：新增 `tests/browser-voice-adapter.spec.ts` 18 例与 `tests/setup.ts`（仅补齐 jsdom 缺失的 `isSecureContext`）；`tests/conversation-page.spec.ts` 20 例（含生产页真实麦克风授权/拒绝与暂停/恢复/结束）；e2e 新增 `e2e/micStub.ts`（仅测试代码）与 `e2e/t133.spec.ts` 11 例、重写 `e2e/t13.spec.ts` 为状态回归；`playwright.config.ts` 使用完整 Chromium + `--use-fake-device-for-media-stream` 支持真实 `getUserMedia`。
- 验证：type-check 0；Vitest 8 文件 120 用例通过；Playwright 4 文件 × 3 视口 90 用例通过；build 通过（70 modules，1.45s）。新截图在 `docs/reports/screenshots/T1.3.3/`，未覆盖 T1.3.2 / T1.1_REVISION。
- 文档与交付：设计契约升级 v1.5，同步更新 `DECISIONS.md`、`TASKS.md`；新增报告 `docs/reports/REVIEW_REPORT_T1.3.3_2026-12-29.md` 与单一 ZIP `docs/reports/deliverables/T1.3.3_BROWSER_MICROPHONE_FOR_CHATGPT.zip`。状态「待 ChatGPT 复审」；真实手机浏览器验证须由用户实际操作，未声称已实测。

## 阶段 1 T1.3.2-5 远端关闭请求失败与超时区分修订（待复审）- 2026-12-29
- 依据 ChatGPT 代码审核结论，仅修正 `ConversationCloseTask.ts` 将远端关闭请求 Promise 被拒绝误记为远端超时的问题；不修改状态机、不接麦克风/豆包、不新增依赖、不改数据库/后端/UI 布局、不开始 T1.3.3。
- 类型修订（`frontend/src/controllers/conversation/types.ts`）：`SessionCloseRecord` 新增 `remote_close_failed: boolean`，`SessionCloseOutcome` 增加 `'remote_failed'`，保留原有字段。四情况字段组合：按时确认 `true/false/false/remote_confirmed`；等待超时 `false/true/false/remote_timeout`；请求失败 `false/false/true/remote_failed`；未提供远端接口 `false/false/false/not_requested`。
- 逻辑修订（`frontend/src/controllers/conversation/ConversationCloseTask.ts`）：请求 Promise reject 或同步抛错统一记 `remote_failed`，清除尚未触发的超时定时器，不设 `remote_close_timed_out = true`，不再重复修改记录或重复触发完成回调；等待超时定时器先触发才记 `remote_timeout`（`remote_close_failed = false`）；超时后迟到确认只补记 `remote_close_confirmed = true`，不改写 `close_outcome`；单次启动与结果确定标记防重复远端请求。远端请求失败属已确定结果，本地释放成功时仍允许控制器发 `CLOSED` → `ended`；不把远端请求失败误认为本地资源释放失败，本地释放失败时仍不伪造 `CLOSED`。
- 测试（`frontend/tests/conversation-controller.spec.ts`）：控制器 31 → 39 例，新增 8 例覆盖 Promise reject、同步抛错、真正超时、正常确认、超时后迟到确认、失败后清定时器与单次回调、销毁后请求失败记录完成、本地释放失败时远端结果已确定也不伪造 `CLOSED`；同步更新既有断言（不迁就代码）。
- 验证：`npm.cmd run type-check` 0；Vitest 7 文件 101 用例通过（36.32s）；Playwright 60 用例通过（34.3s）；`npm.cmd run build` 通过（69 modules，1.37s）；5173 无监听。
- 文档与交付：设计契约升级 v1.4，同步更新 `DECISIONS.md`、`TASKS.md`；新增报告 `docs/reports/REVIEW_REPORT_T1.3.2_REMOTE_FAILURE_REVISION_2026-12-29.md` 与单一 ZIP `docs/reports/deliverables/T1.3.2_REMOTE_FAILURE_REVISION_FOR_CHATGPT.zip`。状态「待 ChatGPT 复审」。

## 阶段 1 T1.3.2-3 ChatGPT 审核意见与生命周期修订（待复审）- 2026-12-29
- 依据 ChatGPT 审核结论，仅修正两个生命周期风险，不扩展功能、不开始 T1.3.3，未修改状态机（11 状态 / 17 事件冻结）。
- 问题 1（本地释放失败不得伪装成功）：`SessionCloseRecord` 新增 `local_release_status: 'pending' | 'succeeded' | 'failed'`、`local_release_failed`、`local_release_error_code`（归一化错误码，仅内部诊断，不向老人显示）。本地释放只有适配器明确成功才写 `local_resources_released = true` 与 `local_resources_released_at`；同步抛错 / Promise reject 记失败、不调用成功分支、不伪造 `CLOSED`、不进入 `ended`、不触发保存，远端 `not_requested` 与本地释放失败分字段表达。失败后尽力再发 `pauseCapture()`，并在 `ending` 仅显示既有「返回首页」入口作为不伪装成功的安全退出（不新增状态/文案/样式、不显示「已结束」「已保存」或错误码）；11 状态无失败终态的设计冲突已上报。
- 问题 2（`dispose` 不得破坏远端关闭流程）：新增无 Vue 依赖的 `frontend/src/controllers/conversation/ConversationCloseTask.ts`，独立承接本地释放、远端关闭与超时定时器；`ConversationController.dispose()` 仅销毁 UI 侧生命周期，不再清除远端超时，不再忽略已启动的远端确认/超时/请求失败，独立 `SessionCloseRecord` 继续完整收尾，但任何关闭结果不调用状态机、不触发保存、不更新已销毁页面；单次启动与结果确定标记防止重复释放/重复远端请求/迟到结果污染。
- 文件变更：新增 `ConversationCloseTask.ts`；修改 `ConversationController.ts`、`types.ts`、`index.ts`、`ConversationView.vue`（仅释放失败时 ending 显示返回首页安全退出）、`conversation-controller.spec.ts`（22 → 31 例）、`conversation-page.spec.ts`（18 → 19 例）；设计契约升级 v1.3，同步更新 `DECISIONS.md`、`TASKS.md`。
- 验证：`npm run type-check` 0；Vitest 7 文件 93 用例通过（45.11s）；Playwright 60 用例通过（36.3s）；`npm run build` 通过（69 modules，1.86s）；5173 无残留监听。
- 报告与交付：`docs/reports/REVIEW_REPORT_T1.3.2_REVISION_2026-12-29.md`；单一交付 ZIP `docs/reports/deliverables/T1.3.2_REVISION_FOR_CHATGPT.zip`。声明：未修改状态机、未接麦克风/豆包、未新增依赖/后端/数据库、未开始 T1.3.3；状态「待 ChatGPT 复审」。

## 阶段 1 T1.3.2 交谈页本地交互开发（待审核）- 2026-12-29
- 依据正式授权实现交谈页本地交互，**不接真实语音**：新增 `frontend/src/controllers/conversation/`（`ConversationController.ts`、`types.ts`、`errors.ts`、`unavailableAdapter.ts`、`index.ts`）；控制器持有响应式 `ConversationState`、唯一调用 `transitionConversation`，命令 `start()` / `pause()` / `resume()` / `end()` / `retryRecovery()` / `resave()`，接收适配器事实事件 `handleAdapterEvent()`，防重复操作，管理独立 `SessionCloseRecord` 与 `SaveStatus`，负责后台暂停、离开页面/卸载幂等清理。
- 结束流程按授权补充 `not_requested`：无远端关闭接口时记录 `remote_close_requested=false`、`close_outcome='not_requested'`；本地释放完成且关闭结果为 `remote_confirmed` / `remote_timeout` / `not_requested` 三者之一时发 `CLOSED` → `ended`，不得永远停在 `ending`、不伪造远端确认、不把本地结束当保存成功；远端关闭超时后允许本地结束，超时后迟到确认只更新关闭记录。`docs/design/T1.3_CONVERSATION_INTERACTION_CONTRACT.md` 升级为 v1.2（新增修订记录、`not_requested` 规则、`close_outcome` 请求中可为 `null`、更新实现状态与差异）。
- 文案：`frontend/src/content/copy.ts` 新增 11 状态正式主文案（开始讲述/正在准备/正在听您讲/正在整理您的话/正在回应/优先听您讲/已暂停/正在结束/已结束/暂时没有连接好/暂时无法继续）、辅助提示（请允许使用麦克风/您可以直接开口说话）、按钮文案、按错误码映射的原因与下一步说明、保存反馈文案；移除旧「准备开始」。
- UI：`frontend/src/views/elder/ConversationView.vue` 重写为状态驱动（`data-status`）；`ready` 有「开始讲述」按钮；方案 A 底部操作（活动态暂停/结束、paused 恢复/结束、ending 无按钮、ended 返回首页、recoverable_error 重试/结束、fatal_error 结束；无打断按钮）；错误态显示原因 + 下一步且不显示错误码；保存反馈仅在 `ended` 且存在真实持久化结果时显示，本轮生产页面不显示「已保存」；静态麦克风视觉无动画；无 mock 对话；接入 `visibilitychange` / `pagehide` / `onBeforeRouteLeave` / `onBeforeUnmount` 生命周期清理。首页、故事页、陪护人页、路由未改。
- 生产默认 `UnavailableVoiceAdapter`：不申请麦克风、不调用 `getUserMedia`、不采集/播放音频、不连接任何语音服务；`connect()` 以 0ms 异步边界如实 reject `VOICE_ADAPTER_UNAVAILABLE` → `recoverable_error`（显示「暂时没有连接好」+「语音功能尚未接入，请稍后再试。」+ 重试/结束）；重试如实 `RECOVERY_FAILED` → `fatal_error`（显示「暂时无法继续」+「语音功能尚未接入，请结束本次讲述。」+ 结束）；不提供 `closeRemoteSession` → `not_requested`。
- 测试：新增 `frontend/tests/conversation-controller.spec.ts`（22 例）、`frontend/tests/conversation-page.spec.ts`（18 例，11 状态文案/按钮渲染、开始/暂停/恢复/结束/重试、保存失败与重新保存、后台暂停、路由离开与卸载清理、生产页面无模拟语音状态）；更新 `frontend/tests/pages.spec.ts`；更新 `frontend/e2e/t11.spec.ts`、`e2e/t11-metrics.spec.ts`（适配新 ready 文案/按钮，回归输出改到 `T1.3.2/regression/`，不覆盖 T1.1 截图）；新增 `frontend/e2e/t13.spec.ts`（真实浏览器 + Playwright 虚拟时钟采集 ready/connecting/recoverable_error/paused/ending/ended/fatal_error 七状态截图，并覆盖首页入口不自动开始、刷新回 ready、不申请麦克风）；`playwright.config.ts` 增加 `desktop-1280x800` 视口工程。
- 验证：`npm run type-check` 0；Vitest 7 文件 83 用例通过；`npm run build` 通过（68 modules，1.41s）；Playwright 60 用例通过（35.2s，3 视口）；新截图 21 张（7 状态 × 375×667 / 390×844 / 1280×800）到 `docs/reports/screenshots/T1.3.2/`；`T1.1_REVISION/` 10 个文件 SHA-256 与改动前一致，未被覆盖。
- 同步更新 `docs/DECISIONS.md`（T1.3.2 实现决策）、`docs/TASKS.md`（T1.3.2 待审核，T1.3.3/T1.3.4 待授权）、`docs/design/T1.3_CONVERSATION_INTERACTION_CONTRACT.md`（v1.2）；新增报告 `docs/reports/REVIEW_REPORT_T1.3.2_2026-12-29.md`（14 节）与交付 ZIP `docs/reports/deliverables/T1.3.2_LOCAL_INTERACTION_FOR_CHATGPT.zip`。
- 声明：未修改状态机文件（`types.ts` / `transition.ts` / `index.ts`）；未申请麦克风、未调用 `getUserMedia`、未采集/播放音频、未连接豆包或后端语音服务、未新增后端语音 API、未实现真实转写/持久化/完整对话文字展示；未新增依赖、未改数据库、未改首页 UI；未开始 T1.3.3/T1.3.4；状态「待审核」。

## 阶段 1 T1.3.1 设计决策落档与规范修订（待确认）- 2026-12-29
- 依据 ChatGPT 对 T1.3.1 的审核决定（设计核对通过；Q1—Q14 正式决定），将 `docs/design/T1.3_CONVERSATION_INTERACTION_CONTRACT.md` 修订为 v1.1（保留 v1.0 修订记录）：新增第 14 节「Q1—Q14 正式决定（已落档）」替代原「待确认问题」；第 2—10 节按决定更新。
- 11 状态正式文案：`ready` 开始讲述、`connecting` 正在准备、`listening` 正在听您讲、`processing` 正在整理您的话、`speaking` 正在回应、`interrupted` 优先听您讲、`paused` 已暂停、`ending` 正在结束、`ended` 已结束、`recoverable_error` 暂时没有连接好、`fatal_error` 暂时无法继续；错误状态按具体原因提供下一步说明。
- 关键落档：Q1 首页入口只进入交谈页、交谈页 `ready` 必须有「开始讲述」按钮、点击后才发 `START` 并申请麦克风；Q3 不新增 `RETRY` 事件，重试为 `ConversationController` 命令，结果经 `RECOVERY_SUCCEEDED`/`RECOVERY_FAILED` 回写；Q4 本地释放不等待后端、远端关闭设超时、超时后允许本地结束并独立记录 `remote_close_confirmed` 等关闭结果（不写入 `ConversationState`、不新增状态/不修改状态机）；Q5 权限申请用 `connecting` + 辅助提示「请允许使用麦克风」；Q6/Q12 保存中/已保存/保存失败为独立辅助反馈（不进入 11 状态，真实持久化驱动；失败必须提示并提供「重新保存」入口，不改变 `ended`）；Q7 刷新回 `ready`、切后台立即停采并暂停、回前台由老人恢复；Q8 不静默自动重连；Q9 正式页面禁止模拟真实语音状态，测试替身仅限测试代码，演示模式须明确标注；Q10 对话文字展示拆为 T1.3.4；Q11 打断期间采集/转写归属留阶段 3；Q13 暂停释放麦克风轨道、恢复重新获取；Q14 VAD 只判断一段输入结束、不新增「思考中」状态。
- 第 13 节锁定 T1.3.2 范围（只实现 `ConversationController`、状态机接线、开始讲述、暂停、恢复、结束、重试、11 状态 UI、方案 A、错误提示、防重复、生命周期清理、测试；不实现真实麦克风/音频播放/豆包/后端语音代理/持久化/真实转写/完整对话文字展示/真实打断检测），并明确无真实适配器时须诚实进入 `recoverable_error`（建议 `VOICE_ADAPTER_UNAVAILABLE`）显示「暂时没有连接好」+「语音功能尚未接入，请稍后再试。」；明确 T1.3.3（`BrowserAudioAdapter`）与 T1.3.4（双方对话文字展示）范围与依赖。
- 同步更新 `docs/DECISIONS.md`（新增「T1.3.1 审核决定落档」段并关闭 Q1—Q14 待确认项）、`docs/TASKS.md`（T1.3 拆分 T1.3.1—T1.3.4，T1.3.1 待确认修订，T1.3.2 起待授权）、`docs/CHANGELOG.md`；新增修订报告 `docs/reports/REVIEW_REPORT_T1.3.1_REVISION_2026-12-29.md`；交付 ZIP `docs/reports/deliverables/T1.3.1_REVISION_DECISIONS_FOR_CHATGPT.zip`。
- 声明：本轮未修改任何业务代码、状态机、UI、配置、依赖、数据库、测试或截图；未请求麦克风；未连接豆包；未运行可能覆盖截图的测试；未开始 T1.3.2；修订状态「待 ChatGPT 确认」。

## 阶段 1 T1.3.1 交谈页交互设计与接口契约核对（待审核）- 2026-12-29
- 只读核对当前仓库：交谈页 `ConversationView.vue` 为静态页（「准备开始」+ 静态麦克风 + 空对话区，无按钮、无生命周期、无状态机引用）；路由 4 条无守卫；状态机 11 状态/17 事件已实现但未被任何页面引用；`copy.ts` 仅 1 个交谈状态文案；`api/http.ts` 仅 `apiGet`；后端仅 `GET /health`；全目录检索无麦克风/音频/WebSocket/SSE 代码。
- 新增设计文档 `docs/design/T1.3_CONVERSATION_INTERACTION_CONTRACT.md`（14 节）：产品目标与交互原则、方案 A 底部操作（暂停/结束、无独立打断按钮）、三个大阶段规则、11 状态 UI 映射表、17 事件 ↔ UI 关系、AI 打断流程（本地停止 ≠ 服务端停止，`USER_INTERRUPTED` → `INTERRUPT_CONFIRMED`）、前后端职责边界、麦克风权限与设备异常映射（建议错误码）、网络中断/刷新/离开/资源释放规则、暂停/恢复/结束规则、当前实现状态、与设计的 17 项差异、T1.3.2/T1.3.3 任务拆分建议、Q1—Q14 待确认问题。
- 新增报告 `docs/reports/REVIEW_REPORT_T1.3.1_2026-12-29.md`（12 节）；交付 ZIP `docs/reports/deliverables/T1.3.1_INTERACTION_CONTRACT_FOR_CHATGPT.zip`（README + 设计文档 + 报告）。
- 声明：未修改任何业务代码/UI/状态机/路由/配置/依赖/数据库/截图/测试；未请求麦克风；未采集/播放/上传音频；未连接豆包或任何语音服务；未运行测试/构建/e2e；未开始 T1.3.2/T1.3.3；状态「待审核」。

## 阶段 1 T1.2 交谈状态机核心（待审核）- 2026-12-29
- 按 `from chatgpt/WorkBuddy_T1.2_交谈状态机任务包/` 实现独立、强类型、纯函数的交谈状态机：新增 `frontend/src/domain/conversation/{types.ts,transition.ts,index.ts}`（11 状态 discriminated union、17 事件、`transitionConversation` 结构化接受/拒绝、终态保护、未知事件防御、错误上下文复制、输入不可变）。
- 新增 `frontend/tests/conversation-state-machine.spec.ts`（33 个用例，含 11×17=187 组合全量转换矩阵与不可变性测试）；Vitest 全量 5 文件 43 用例通过。
- 新增设计说明 `docs/design/T1.2_CONVERSATION_STATE_MACHINE.md`；规范与验收清单工作副本复制到 `docs/phase1/`；新增报告 `docs/reports/REVIEW_REPORT_T1.2_2026-12-29.md`。
- 验证：type-check 0；Vitest 43 passed；build 通过（57 modules，产物与上一轮完全一致，状态机未进入打包）；未配置 lint；`git diff --check` 0；未改 T1.1 页面/文案/路由/依赖/后端；未接麦克风/豆包/网络/音频；未开始 T1.3。

## 阶段 1 T1.1 修订截图打包（待审核）- 2026-12-29
- 按 `from chatgpt/WorkBuddy_T1.1_REVISION截图打包任务/` 核验 `docs/reports/screenshots/T1.1_REVISION/`（8 PNG + 2 metrics JSON，齐全有效），生成 `docs/reports/deliverables/T1.1_REVISION_SCREENSHOTS_FOR_CHATGPT.zip`（207,282 字节，顶层 `T1.1_REVISION/` 含 10 个文件），重新打开 ZIP 清单并解压核验 PNG 解码与 SHA-256 一致。
- 未修改任何源码/样式/测试/配置/文案，未改动原截图目录，未重拍，未开始 T1.2。

## 阶段 1 T1.1 UI 有限修订（待审核）- 2026-12-29
- 依据 ChatGPT `T1.1_UI_REVIEW_DECISIONS.md`（任务包 `from chatgpt/WorkBuddy_T1.1_UI修订任务包/`，工作副本 `docs/phase1/T1.1_UI_REVIEW_DECISIONS.md`）实施三项修订：正在讲述页删除两条示意对话（含卡片）及禁用「暂停」「结束」按钮，对话区域留白；陪护人页删除「进入陪护人端」按钮与「陪护人入口」区块标题，说明改为「回忆录管理功能尚未开放。」；首页与我的故事页未改。
- 源码：修改 `ConversationView.vue`、`CaregiverHomeView.vue`、`content/copy.ts`；删除 `src/mocks/t11.ts`；`ConversationTranscriptBlock.vue`、`PrimaryActionButton.vue` 保留（暂未引用）。未改 token/路由/依赖/配置。
- 测试：更新 `tests/pages.spec.ts`、`e2e/t11.spec.ts`、`e2e/t11-metrics.spec.ts`（截图与指标输出改到 `docs/reports/screenshots/T1.1_REVISION/`，命名 `<视口>_<页面>.png`；新增无 mock/无按钮与陪护人仅状态断言）。
- 验证：type-check 0；Vitest 4 文件 10 用例通过（26.91s）；Playwright 22 passed（17.2s，双视口各 11 项）；build 通过（57 modules，1.40s）。新截图 8 张 + 2 份 metrics JSON；原 `T1.1/`、`T1.1_REVIEW/` 未改动。
- 新增报告 `docs/reports/REVIEW_REPORT_T1.1_UI_REVISION_2026-12-29.md`。未开始 T1.2，未接语音 API，未新增依赖。

## 阶段 1 T1.1-SCREENSHOTS 截图核验与打包（待审核）- 2026-12-29
- 按 `from chatgpt/WorkBuddy_T1.1_截图采集与打包任务包.zip` 执行 `T1.1-SCREENSHOTS`：核验 `docs/reports/screenshots/T1.1/` 中 8 张 PNG（全部有效：750×1334 / 780×1688，对应 375×667 / 390×844 视口 @2x，CRC/IDAT/IEND 校验通过，内容与页面一致），全部复用、未重拍。
- 复制到 `docs/reports/screenshots/T1.1_REVIEW/` 并重命名为 `375x667_home.png` 等 8 个文件，新增 `SCREENSHOT_INDEX.md`、`README.txt`。
- 生成交付 ZIP `docs/reports/deliverables/T1.1_SCREENSHOTS_FOR_CHATGPT.zip`（293,231 字节，顶层目录 `T1.1_SCREENSHOTS_FOR_CHATGPT/`，含 8 PNG + 索引 + README），已重新打开并解压核验通过。
- 新增执行报告 `docs/reports/REVIEW_REPORT_T1.1_SCREENSHOTS_2026-12-29.md`。未修改任何产品代码/样式/路由/测试/文案，未安装依赖，未开始 T1.2。

## 阶段 1 T1.1 老人端页面结构与视觉基础（待审核）- 2026-12-29
- 设计基线：ChatGPT 设计包 v0.2（`from chatgpt/老人个人回忆录工具_WorkBuddy开发资料包_v0.2`，原始资料包未改动）；设计文档复制到 `docs/phase1/` 作为工作副本。
- 视觉基础：新增 `src/styles/tokens.css`（颜色、圆角、间距、控件高度、字号 token）与 `src/styles/base.css`（重置、焦点轮廓、`.visually-hidden`）。
- 组件：新增 `AppShell`、`PageHeader`、`PrimaryActionButton`、`EmptyState`、`StoryList`、`StoryListItem`、`ConversationTranscriptBlock`；文案集中在 `src/content/copy.ts`。
- 页面与路由：`/`（老人端首页）、`/conversation`（交谈页静态布局，状态「准备开始」，暂停/结束禁用）、`/stories`（空状态「还没有故事」，不伪造数据）、`/caregiver`（陪护人入口占位，按钮禁用）。
- 测试：Vitest 新增 `tests/app.spec.ts`、`tests/pages.spec.ts`、`tests/story-list.spec.ts`；新增 Playwright 配置与 `e2e/t11.spec.ts`、`e2e/t11-metrics.spec.ts`（375×667、390×844 真实浏览器截图与尺寸校验）。
- 工程配置：`vite.config.ts` 调整构建缓存目录到本机临时目录、构建前仅清理 dist 旧文件（`emptyOutDir: false`，适配 SMB 盘无法删除目录的沙箱限制）；`playwright.config.ts` 输出目录放到本机临时目录，浏览器缓存位于 `Z:\老人个人回忆录工具\memoir-web\.cache\ms-playwright`（`.gitignore` 已忽略）。
- 依赖：`frontend/package.json` 新增 devDependency `@playwright/test@1.66.1` 与脚本 `test:e2e`；未新增运行时依赖，未引入 Pinia/Axios/UI 组件库。
- 新增审核报告 `docs/reports/REVIEW_REPORT_T1.1_2026-12-29.md` 与 8 张真实浏览器截图、2 份尺寸采集 JSON。未开始 T1.2—T1.5。

## 阶段 0 收尾准备事项 T0.6—T0.7（Gate 1 通过后，待审核）- 2026-12-29
- Git：使用 WorkBuddy 内置 PortableGit 2.55.0 在工程根执行 `git init -b main`；未配置全局身份、未执行首次提交、未添加远程。
- 依赖：`backend/requirements.txt` 显式锁定 `pydantic==2.14.4`；保留 `httpx2==2.18.4`（开发依赖，不更换）；新增 `docs/DEPENDENCIES.md` 记录依赖清单、锁定策略、httpx2 来源与兼容性核查、Playwright 缓存规划。
- 文档：明确 `memoir-web/docs/` 为唯一日常工作规范副本，原始资料包只读；`README.md` 增加 Git、依赖与文档约定、Playwright 缓存说明并更新状态；`TASKS.md` 标记 T0.4/T0.5 已通过、新增 T0.6/T0.7（待审核）、阶段 1 标记「阻塞：等待 ChatGPT 正式 UX/UI 设计规范」；`DECISIONS.md` 追加 Gate 1 审核结论与准备事项。
- `.gitignore` 增加 `.cache/`（阶段 1 Playwright 浏览器缓存计划位置）。
- 备份：暂不设置自动备份任务，继续保留手动脚本。
- 新增审核报告 `docs/reports/REVIEW_REPORT_T0.6-T0.7_2026-12-29.md`。未开始阶段 1 UI 编码。

## 阶段 0 T0.4—T0.5 工程骨架与最小验证（待审核）- 2026-12-29
- 按负责人 2026-12-29 补充决定，在 `Z:\老人个人回忆录工具\memoir-web\` 创建正式工程骨架（资料包保持原样）。
- 后端：FastAPI 应用入口、配置管理（`app/core/config.py`）、SQLAlchemy 引擎与会话、最小 `PersonProfile` 模型、Alembic 迁移、`GET /health`、pytest 测试。
- 前端：Vue 3 + TypeScript + Vite + vue-router 最小骨架（老人端 `/`、陪护人端 `/caregiver` 占位页）、REST 客户端封装、Vitest 测试。
- 配置：根目录 `.env.example`、`.gitignore`、`.editorconfig`；数据库与文件路径全部通过配置管理。
- 备份：新增 `scripts/backup.py`、`scripts/restore.py` 与 `docs/BACKUP.md`。
- 文档：复制资料包文档至 `memoir-web/docs/`；`ARCHITECTURE.md` 增加第 6 节「当前开发阶段存储方案（临时方案）」；`API_SPEC.md` 补充已实现 `/health` 契约；`TASKS.md` 更新状态；新增 `docs/DECISIONS.md`、`README.md`。
- 新增审核报告 `docs/reports/REVIEW_REPORT_T0.4-T0.5_2026-12-29.md`。未进入阶段 1，未接入豆包 API。

## 阶段 0 T0.1—T0.3 环境检查报告（待审核）- 2026-12-29
- 完成本机环境检查（OS、Node、npm、Python、Git、磁盘、依赖源可达性）。
- 完成目标目录只读检查，未覆盖任何既有文件。
- 提交目录结构方案与依赖版本建议；新增 `docs/reports/REVIEW_REPORT_T0_2026-12-29.md`。
- `docs/TASKS.md` 中 T0.1—T0.3 标记为「待审核」。
- 未创建工程骨架，未编写业务代码，未接入豆包 API；等待 ChatGPT 审核。

## v0.1 - 初始开发资料包
- 建立产品定位、需求、UX/UI、架构、数据库、接口、开发、任务、测试和 WorkBuddy 审核规范。
- 明确 SQLite 为第一阶段数据库。
- 明确 WorkBuddy 必须在各审核关口暂停并提交报告。
