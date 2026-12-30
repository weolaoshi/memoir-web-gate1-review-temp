# T3-BATCH-03-GATE-01｜交付门一正式交付报告（file.kiwi 交付）

- 日期：2026-12-30
- 任务：`T3-BATCH-03` 交付门一「桥接与上行音频」（原 03-1 + 03-2），依据 `docs/T3-BATCH-03-PLAN.md` §C.1，用户正式授权后实施
- 交付方式：**file.kiwi 共享文件夹**（已停止 GitHub 上传/Release/附件/权限排查）
- 状态：**待 ChatGPT 独立复审**；门二、门三未开始编码

## 1. 工作区与 Git 状态（实际核验）
- 私有仓库 `weolaoshi/memoir-web` 当前 HEAD：`328b6215299227e76ace120d5c3c61bd9db00e13`
- 代码基线：`d800c9e`（T3-BATCH-03-PLAN-REVISION-02 四文档 diff 证据提交）
- 门一实现提交：`bc808bb`（15 文件，2068 insertions / 6 deletions）；补丁证据提交：`328b621`（新增 `docs/reports/T3_BATCH_03_GATE_1_CODE_DIFF.patch`）
- 工作区状态：`git status --short` 为空、`git diff --stat` 为空（全部修改已提交，无未提交修改）
- GitHub 交付状态：本地公开克隆已生成 `e426a61` 但未推送成功（schannel SSL 握手失败 / CONNECT 502）；**按新指令停止继续尝试 GitHub 推送，不 reset/rebase/强推，不丢弃任何已有提交或文件**。

## 2. 完整交付包
- `T3-BATCH-03-GATE-01-DELIVERY.zip`：21 个文件，完整代码、测试、文档、PATCH、命令输出与报告；`testzip()` 通过；包内每个源文件与工作区逐字节一致。
  - SHA-256：`ff8f919a50cb605660b16ec2c669c47c80bd0920aad73b9f1a743e2fc94f12a5`
  - 大小：184,320 B
- `T3-BATCH-03-GATE-01-MANIFEST.txt`：文件清单与大小/SHA-256。
- 本报告 `T3-BATCH-03-GATE-01-REPORT.md`。

## 3. 功能实现与文件变更（实际工作区）
### 运行时源码（5 文件）
- `frontend/src/api/http.ts`：新增 `apiPost<T>(path, body?, signal?)`，仅原生 fetch，支持 AbortSignal。
- `frontend/src/controllers/voice/realtimeBridgeClient.ts`：短期令牌获取、WS 建连、首条 `session.start`、6 类上行、12 类下行解析 `parseServerMessage`、`bytesToBase64`、`buildWebSocketUrl`、`classifyCloseCode`、`RealtimeBridgeError`；严格分离 `bridgeSessionId`（`vs_` 令牌绑定）与 `upstreamSessionId`（豆包上游）；空闲超时兼容 `error` + WS close，不依赖 `session.closed`；`connect(signal)` 与幂等 `close()`。
- `frontend/src/controllers/voice/pcm-processor.worklet.ts`：`PcmResampler`（跨块相位连续线性插值重采样至 16 kHz）、`downmixToMono`、`encodeInt16LE`（显式小端）、320 采样/640 B 帧、`registerPcmWorkletProcessor`。
- `frontend/src/controllers/voice/audioWorklet.ts`：`?worker&url` 加载器 `loadPcmWorklet()`。
- `frontend/src/controllers/voice/audioCapturePipeline.ts`：`AudioCapturePipeline` 与 `startCaptureAndBridge`；20 ms 定时节拍每拍最多派发 1 帧 640 B（绝不批量突发），`pause()`/`stop()` 零帧产出，逐轨释放 MediaStreamTrack + AudioWorkletNode + AudioContext + 定时器；并行编排麦克风/令牌/WS 并在任一失败或取消时统一清理。

### 测试与契约夹具（4 文件）
- `frontend/tests/fixtures/bridge-gate1-contract.json`：前后端共享的 6 类上行、12 类下行、11 条豆包事件夹具。
- `frontend/tests/realtime-bridge-client.spec.ts`（16 例）
- `frontend/tests/audio-capture-pipeline.spec.ts`（11 例）
- `backend/tests/test_voice_bridge_gate1_protocol.py`（3 例，跨语言协议集成）

### 文档与证据
- `docs/API_SPEC.md` §5：空闲超时描述按 `bridge.py::_finalize` 修正为 `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` + `1000`，明确不发送 `session.closed`；后端业务行为零改动。
- `docs/T3-BATCH-03-PLAN.md`：§0 第 3 项 `§D.6→§D.1`；§C.2 `§B.2.4→§B.2 第 4 项`；门一状态更新为「已实现，待复审」。
- `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`：同步门一实现记录。
- `docs/reports/T3_BATCH_03_GATE_1_CODE_DIFF.patch`：基线 `d800c9e` → `bc808bb` 完整补丁（110,767 B，15 个 `diff --git`），已在 `git archive d800c9e` 干净基线上通过 `git apply --check` 与 `git apply`。
- `docs/reports/T3_BATCH_03_GATE_1_COMMAND_OUTPUT.txt`：四项验证完整真实命令与输出。

## 4. 测试实际执行结果（完整输出见 ZIP 内 COMMAND_OUTPUT.txt）
| 验证项 | 命令 | 实际结果 |
|---|---|---|
| 前端类型检查 | `cd frontend && npm run type-check` | EXIT=0，0 errors |
| 前端单测全量 | `cd frontend && npx vitest run` | EXIT=0，11 文件 **173 passed**（门一新增 27 例：16 + 11；既有 146 例回归通过） |
| 前端构建 | `cd frontend && npm run build` | EXIT=0，77 modules，1.44s |
| 后端全量回归 | `cd backend && .venv/Scripts/python.exe -m pytest -q` | EXIT=0，**96 passed**（既有 93 例 + 门一共享契约集成 3 例） |

无失败用例。

## 5. 异步初始化失败资源清理验收证据（任务第五节）
`startCaptureAndBridge` 统一并行编排与 `AbortController` 清理，单测 `frontend/tests/audio-capture-pipeline.spec.ts` 覆盖：
1. 麦克风授权成功 + 令牌获取失败 → 音轨 `stop()` 计数 1、无 WebSocket、AudioContext 关闭；
2. 令牌成功 + WS 建连失败（1013）→ 音轨 `stop()`、AudioContext 关闭、WebSocket 监听器清零、socket readyState=3；
3. WS 已建立 + 首条 `session.start` 被拒（`VOICE_SESSION_UNAUTHORIZED`）→ 音轨 `stop()`、AudioContext 关闭、WS 关闭、监听器清零；
4. 异步授权过程中用户取消/离页 → 迟到 MediaStream 立即逐轨释放，未调用 `audioWorklet.addModule`、未创建 AudioContext、WebSocket 关闭且无遗留监听器。

## 6. 受保护范围核实
`git diff --name-only` 核实零改动：`frontend/src/domain/conversation/`、`frontend/src/controllers/conversation/`（含 `ConversationController`、`ConversationCloseTask`、`BrowserVoiceAdapter`）、`backend/app/**`（含 `bridge.py`、`api/voice.py`、`session_auth.py`、`limiters.py`、`doubao_client.py`、`doubao_protocol.py`）、`frontend/vite.config.ts`、`package.json`、`package-lock.json`、`backend/requirements.txt`、`.env.example`；未新增依赖，未修改仓库可见性。

## 7. 已知问题、未完成事项与需 ChatGPT 复核事项
- 门一模块尚未接入生产入口（由门二 `RealtimeVoiceAdapter` 与 `ConversationView` 接线），因此生产构建仍为 77 modules；AudioWorklet 资源 URL 由 Vite `?worker&url` 转换并在 Vitest/Vite 环境中成功加载，真机浏览器加载行为与手机实际采样率需在门二/门三及真实联调验证。
- 本地 VAD、下行播放队列、消息聚合、暂停/恢复、8 分钟上限、页面级 `remoteCloseTimeoutMs=5000` 属门二/门三，本轮未实施、未声称完成。
- 未进行真实豆包 API 联调；真实上游字段名与计费未验证。
- 请重点复核：并行异步清理的竞态边界、`RealtimeBridgeClient` 对 `error`+close 空闲超时的处理、两类 `sessionId` 是否严格分离、640 B 实时节奏是否存在突发风险、跨语言共享契约夹具是否与后端 `bridge.py` 一致。

## 8. 合规声明
未修改已完成业务代码以适配交付；未启动门二/门三；未调用真实豆包 API、未配置真实 API Key、未开通付费服务、费用 0 元；未 reset/rebase/强推或丢弃任何提交与文件；GitHub 交付已按指令停止。完成后立即停止，等待 ChatGPT 通过 file.kiwi 取得材料并独立复审。
