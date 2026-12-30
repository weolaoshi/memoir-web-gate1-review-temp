# T3-batch-03-gate-1｜交付门一：桥接与上行音频 复审材料

- 任务：`T3-BATCH-03` 交付门一（合并原 `03-1 + 03-2`），依据 `docs/T3-BATCH-03-PLAN.md` §C.1，用户正式授权后实施
- 代码基线：`d800c9e`；门一实现提交 `bc808bb`；完整补丁证据提交 `328b621`（私有 `weolaoshi/memoir-web`）
- 公开目录为**新建独立目录**，未覆盖 `T3-batch-02/`、`T3-batch-02-revision-01/`、`T3-batch-03-plan-revision-02/`
- 状态：**待 ChatGPT 独立复审**；门二、门三未开始编码，未调用真实豆包 API、费用 0 元

## 目录内容

| 文件 | 说明 |
|---|---|
| `REVIEW_REPORT_T3_BATCH_03_GATE_1_2026-12-30.md` | 完整实施报告（目标、范围、逐文件修改、裁决落实、失败清理、测试矩阵、命令输出、补丁验证、风险、合规声明） |
| `CHANGED_FILES.md` | 修改文件完整清单与逐文件说明、受保护路径核实 |
| `T3_BATCH_03_GATE_1_CODE_DIFF.patch` | 顶层完整代码补丁（基线 `d800c9e` → `bc808bb`，15 文件；`git apply --check` 与 `git apply` 均在干净基线通过） |
| `T3_BATCH_03_GATE_1_COMMAND_OUTPUT.txt` | 四项验证的完整真实命令与输出 |
| `frontend/src/api/http.ts`、`frontend/src/controllers/voice/*` | 新增/修改的前端运行时代码 |
| `frontend/tests/*`、`frontend/tests/fixtures/bridge-gate1-contract.json`、`backend/tests/test_voice_bridge_gate1_protocol.py` | 新增单测与前后端共享协议契约集成测试 |
| `docs/API_SPEC.md`、`docs/T3-BATCH-03-PLAN.md`、`docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md` | 同步更新的项目正式文档 |

## 核心验证结果

- 前端 `npm run type-check`：0 errors；`npx vitest run`：11 文件 **173 passed**（门一新增 27 例）；`npm run build`：通过（77 modules，1.44s）。
- 后端 `pytest -q`：**96 passed**（既有 93 例回归 + 门一共享契约集成 3 例）。
- 补丁在 `git archive d800c9e` 干净基线上 `git apply --check` 与 `git apply` 均 exit 0。
- 裁决 1（空闲超时 `error`+close，仅修 `docs/API_SPEC.md` §5，后端行为零改动）与裁决 3（`bridgeSessionId` / `upstreamSessionId` 分离）已落实；音频上行 16 kHz/mono/int16 小端/20 ms 640 B、每帧 ≤640 B、按实时节奏发送；多环节并行失败清理已覆盖测试。
- 未修改状态机、`ConversationController` 转换规则、`BrowserVoiceAdapter`、后端 S1—S8、豆包协议与错误分类、依赖与配置；未调用真实豆包 API、费用 0 元。
