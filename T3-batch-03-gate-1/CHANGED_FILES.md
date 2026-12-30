# T3-BATCH-03 交付门一 文件变更清单

私有 `weolaoshi/memoir-web` 提交 `bc808bb`（实现）与 `328b621`（补丁证据），基线 `d800c9e`；共 15 个实现文件 + 1 个补丁证据文件。

## 运行时源码（5 文件）
- `frontend/src/api/http.ts`（修改）：新增 `apiPost<T>(path, body?, signal?)`，仅原生 fetch，不引入 Axios；支持 AbortSignal；错误统一为 `ApiError`。
- `frontend/src/controllers/voice/realtimeBridgeClient.ts`（新增）：`RealtimeBridgeClient`、令牌获取、`session.start` 首条消息、6 类上行发送、12 类下行解析 `parseServerMessage`、`bytesToBase64`、`buildWebSocketUrl`、`classifyCloseCode`、`RealtimeBridgeError`；`bridgeSessionId` 与 `upstreamSessionId` 分离；空闲超时兼容 `error` 与 WebSocket close；`connect(signal)` 支持取消；`close()` 幂等移除全部监听器与定时器。
- `frontend/src/controllers/voice/pcm-processor.worklet.ts`（新增）：`PcmResampler`（跨块相位连续线性插值 44.1/48 kHz→16 kHz）、`downmixToMono`、`PcmResampler.encodeInt16LE`（显式小端）、320 采样/640 B 帧打包、`registerPcmWorkletProcessor`。
- `frontend/src/controllers/voice/audioWorklet.ts`（新增）：`?worker&url` 加载器与 `loadPcmWorklet()`，不可用时如实抛出。
- `frontend/src/controllers/voice/audioCapturePipeline.ts`（新增）：`AudioCapturePipeline` 与 `startCaptureAndBridge`；`getUserMedia` 仅在 `start()` 调用、异步授权竞态保护、迟到流逐轨释放；20 ms 定时器每拍最多派发 1 帧 640 B（绝不批量突发）、`pause()`/`stop()` 零帧、逐轨释放 MediaStreamTrack + AudioWorkletNode + AudioContext + 定时器；并行编排麦克风/令牌/WS 三环节并在任一失败或取消时统一清理。

## 测试与共享契约夹具（4 文件）
- `frontend/tests/fixtures/bridge-gate1-contract.json`（新增）：前后端共用的 6 类上行、12 类下行、11 条豆包事件夹具。
- `frontend/tests/realtime-bridge-client.spec.ts`（新增，16 例）：URL/Base64/12 类解析/关闭码分类、握手与两类 ID 分离、12 类下行投递、6 类上行与 640 B 校验、空闲超时 error+close、幂等 close、不安全上下文/令牌失败/关闭失败/授权失败/取消Connections 清理、共享契约夹具。
- `frontend/tests/audio-capture-pipeline.spec.ts`（新增，11 例）：重采样与 int16 小端编码、Worklet 处理器注册与 640 B 帧、20 ms 单帧节奏与零突发、pause/stop 零帧与资源释放、AudioWorklet 不可用清理、并行异步 4 类失败清理场景。
- `backend/tests/test_voice_bridge_gate1_protocol.py`（新增，3 例）：后端解析前端 6 类上行、640 B 上限与非法 Base64 拒绝、`map_doubao_event` 与前端 12 类下行字段一致性、空闲超时语义核对。

## 文档与证据（7 文件）
- `docs/API_SPEC.md`：§5 空闲超时描述按 `bridge.py::_finalize` 真实行为修正（`error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` + `1000`，不发送 `session.closed`）。
- `docs/T3-BATCH-03-PLAN.md`：§0 第 3 项 `§D.6→§D.1`；§C.2 `§B.2.4→§B.2 第 4 项`；更新门一状态为「已实现，待复审」。
- `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`：记录门一实现、裁决落实与待复审状态。
- `docs/reports/T3_BATCH_03_GATE_1_COMMAND_OUTPUT.txt`：四项验证完整命令与输出。
- `docs/reports/T3_BATCH_03_GATE_1_CODE_DIFF.patch`：基线 `d800c9e` → `bc808bb` 完整补丁（110,767 B，15 文件）。

## 明确未修改（已通过 `git diff --name-only` 核实为空）
- `frontend/src/domain/conversation/`、`frontend/src/controllers/conversation/`（含 `ConversationController`、`ConversationCloseTask`、`BrowserVoiceAdapter`）
- `backend/app/**`（含 `bridge.py`、`api/voice.py`、`session_auth.py`、`limiters.py`、`doubao_client.py`、`doubao_protocol.py`）
- `frontend/vite.config.ts`、`package.json`、`package-lock.json`、`backend/requirements.txt`、`.env.example`
- 门二、门三的任何业务代码；`T3-batch-02/`、`T3-batch-02-revision-01/`、`T3-batch-03-plan-revision-02/` 历史公开目录
