# T3-BATCH-03 交付门一：桥接与上行音频｜实施报告

- 日期：2026-12-30
- 依据：用户正式授权 + `docs/T3-BATCH-03-PLAN.md` §C.1（REVISION-02）
- 基线：`d800c9e`；实现提交 `bc808bb`；补丁证据提交 `328b621`（私有 `weolaoshi/memoir-web`）
- 状态：**待 ChatGPT 独立复审**；门二、门三未开始，未调用真实豆包 API、费用 0 元

## 1. 目标与范围
建立浏览器到后端的安全实时通道，把真实麦克风音频转换为符合后端/豆包约束的 640 B 帧按实时节奏发送：WebSocket 桥接客户端、令牌获取、上行 6 类/下行 12 类解析基础、AudioWorklet 采集与重采样、mono/int16 小端编码、20 ms/640 B 分帧、实时节奏发送、关闭与资源清理、单测与协议集成测试、`docs/API_SPEC.md` §5 修正及规划两处交叉引用修正。

## 2. 裁决落实
| 裁决 | 落实方式 |
|---|---|
| 1 空闲超时 | `docs/API_SPEC.md` §5 按 `bridge.py::_finalize` 真实行为修正为 `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` + `1000`，明确不发送 `session.closed`；`RealtimeBridgeClient` 同时监听 `error` 与 WebSocket close，不依赖 `session.closed`；后端业务行为零改动 |
| 3 两类 sessionId | `bridgeSessionId` = `session.start.sessionId`（`vs_` 令牌绑定 ID）；`upstreamSessionId` = `session.created.sessionId`（豆包上游 ID）；字段独立、禁止混用，测试逐项断言 |
| 音频规格 | 实际采样率线性插值重采样至 16 kHz、mono 降混、int16 小端、320 采样/20 ms/640 B；主线程 20 ms 定时节拍每拍最多 1 帧，超过缓冲直接丢弃（无批量突发）；`sendAudioFrame` 校验 1—640 B |
| 其他 | 默认 `VOICE_PROVIDER=mock`；不自动重连、不伪造关闭确认；不修改状态机、控制器转换规则、`BrowserVoiceAdapter`、S1—S8、豆包协议与错误分类、依赖与配置 |

## 3. 并行异步失败清理（任务第五节）
`startCaptureAndBridge` 并行编排麦克风授权、令牌获取、WebSocket 建连；通过 `AbortController` 统一取消，任一失败或取消/离页时清理麦克风 `MediaStreamTrack`、AudioWorkletNode、AudioContext、WebSocket 与全部监听器。已覆盖 4 类场景：
1. 麦克风授权成功但令牌获取失败 → 音轨 `stop()`、无 WS；
2. 令牌成功但 WS 建连失败（1013）→ 音轨 `stop()`、AudioContext 关闭、监听器清零；
3. WS 已建立但 `session.start` 被拒（`VOICE_SESSION_UNAUTHORIZED`）→ 音轨 `stop()`、AudioContext 关闭、WS 关闭、监听器清零；
4. 异步授权过程中用户取消/离页 → 迟到 MediaStream 立即逐轨释放，未创建 AudioWorklet/AudioContext，WS 关闭且无遗留监听器。

## 4. 测试矩阵与执行结果
| 验证项 | 命令 | 结果 |
|---|---|---|
| 前端类型检查 | `cd frontend && npm run type-check` | 0 errors（EXIT=0） |
| 前端单测（全量） | `cd frontend && npx vitest run` | 11 文件 **173 passed**（门一新增 27 例：16 + 11；既有 146 例回归通过） |
| 前端构建 | `cd frontend && npm run build` | 通过（77 modules，1.44s；门一模块尚未由生产入口导入，将在门二接线） |
| 后端全量回归 | `cd backend && .venv/Scripts/python.exe -m pytest -q` | **96 passed**（既有 93 例 + 门一共享契约集成 3 例） |

门一新增 27 例覆盖：令牌获取及失败、WS 建连/首条 `session.start`/关闭码、两类 `sessionId` 分离、12 类下行解析基础、空闲超时 error+close 兼容（无 `session.closed`）、16 kHz 重采样与相位连续性、int16 小端编码、Worklet 640 B 帧、640 B 分帧上限与非法帧拒绝、20 ms 实时节奏零突发、停止采集后零帧产出、AudioContext/节点/音轨释放、幂等 `close()`、4 类并行失败清理、前后端共享协议契约夹具双向验证。

完整真实命令与输出见 `T3_BATCH_03_GATE_1_COMMAND_OUTPUT.txt`（顶层与 `docs/reports/` 一致）。

## 5. 补丁与文档核实
- 补丁 `T3_BATCH_03_GATE_1_CODE_DIFF.patch`（110,767 B，15 个 `diff --git`），基线 `d800c9e` → `bc808bb`。
- 验证：在 `git archive d800c9e` 干净基线上 `git apply --check` → `PATCH_CHECK_OK`，`git apply` → `PATCH_APPLY_OK`。
- `git diff --check` 退出码 0；受保护路径 `git diff --name-only` 输出为空。
- 文档修正：`docs/T3-BATCH-03-PLAN.md` §0 第 3 项 `§D.6→§D.1`、§C.2 `§B.2.4→§B.2 第 4 项`；`docs/API_SPEC.md` §5 空闲超时描述修正；`docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md` 同步。

## 6. 尚存风险与未完成项
- 门一模块尚未接入生产页面（由门二 `RealtimeVoiceAdapter` 与 `ConversationView` 接线），因此生产构建模块数仍为 77；AudioWorklet 资源 URL 由 Vite `?worker&url` 转换并在测试环境中成功加载，真机浏览器加载与手机实际采样率需在门二/门三及真实联调阶段验证。
- 本地 VAD、下行播放队列、消息聚合、暂停/恢复、8 分钟上限、5000ms 页面级远端关闭超时均属门二/门三，本轮未实施。
- 未进行真实豆包 API 联调；未验证真实上游字段名与真机麦克风行为。

## 7. 合规声明
本轮未修改状态机、`ConversationController` 转换规则、`BrowserVoiceAdapter`、后端 S1—S8、豆包协议与错误分类、依赖或配置；未修改 GitHub 仓库可见性；未调用真实豆包 API、未配置或上传真实 API Key、未开通付费服务、费用 0 元；未开始门二、门三。完成后立即停止，等待 ChatGPT 独立复审。
