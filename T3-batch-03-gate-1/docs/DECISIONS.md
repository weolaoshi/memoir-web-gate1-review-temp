# DECISIONS.md｜决策记录

## 2026-12-29 负责人补充决定（阶段 0 存储与工程位置）

背景：WorkBuddy 在 T0.1—T0.3 报告中指出工作区 `Z:` 为 SMB 网络共享盘，并提出是否改用本地磁盘等问题。负责人确认如下：

1. 当前阶段接受在现有网络共享盘架构下开发，不再要求寻找本地固定磁盘作为开发前置条件。
2. 正式工程根目录采用 `Z:\老人个人回忆录工具\memoir-web\`。
3. 原始开发资料包 `回忆录项目_WorkBuddy开发资料包_v0.1\` 保持原样，不覆盖。
4. 当前阶段 SQLite 暂时放在工程的 `storage\db\` 目录，仅用于开发和测试。
5. 图片、音频、导出文件等统一放在 `storage\` 下分类管理。
6. 数据库路径和文件存储路径必须通过配置管理，不能散落硬编码在业务代码中。
7. 暂时按单机、单实例开发使用，不允许多台计算机同时访问和写入同一个 SQLite 数据库。
8. 增加数据库和文件的备份说明及操作脚本设计，避免网络共享盘异常导致数据丢失。
9. 在架构文档中明确标注：当前网络共享盘方案是临时开发方案，正式部署前必须重新评估存储位置和数据库部署方式。

落实位置：
- 架构说明：`docs/ARCHITECTURE.md` 第 6 节；
- 配置管理：`backend/app/core/config.py`、`.env.example`；
- 备份说明与脚本：`docs/BACKUP.md`、`scripts/backup.py`、`scripts/restore.py`。

## 2026-12-29 Gate 1 审核结论与阶段 1 前准备事项（ChatGPT 审核 + 负责人转达）

审核结论：**Gate 1 通过，可以进入阶段 1。**

准备事项（本轮仅完成这些事项与文档记录，不开始阶段 1 UI 编码）：
1. 初始化本地 Git 仓库（`git init`），不要求配置全局用户身份，不执行首次提交。→ 已用内置 PortableGit 执行 `git init -b main`，未提交、未设身份、未加远程。
2. 保持原始资料包只读，`memoir-web/docs/` 作为唯一日常工作规范副本。→ 已在 README / DECISIONS 记录；资料包不再改动。
3. 后续依赖维护中显式锁定当前实际使用的 Pydantic 版本。→ `backend/requirements.txt` 已写入 `pydantic==2.14.4`。
4. 暂时保留当前 httpx2 方案，不擅自更换；后续提供依赖来源及兼容性核查结果。→ 已在 `docs/DEPENDENCIES.md` 记录来源与兼容性核查（httpx2 2.18.4，pydantic 组织维护，Requires-Python >=3.11，仅测试使用）。
5. 阶段 1 计划引入 Playwright，浏览器缓存优先放 Z 盘，避免占用 C 盘。→ 规划 `PLAYWRIGHT_BROWSERS_PATH=Z:\老人个人回忆录工具\memoir-web\.cache\ms-playwright`，`.cache/` 已加入 `.gitignore`。
6. 暂时不设置自动备份任务，继续保留手动备份脚本。→ 保持 `scripts/backup.py` / `scripts/restore.py` 手动执行。

阶段 1 边界：产品交互、界面布局、视觉规范由 ChatGPT 统一设计；收到正式 UX/UI 设计规范后再开始编码。
补充说明：负责人本地未单独安装 Git 客户端（使用 WorkBuddy 内置 PortableGit），已在浏览器登录 GitHub；当前仓库仅本地初始化，不涉及远程推送。

## 2026-12-29 T1.1 实现决策（ChatGPT 设计包 v0.2）

1. 设计基线：以 ChatGPT 设计包 v0.2 的 `01_PRODUCT_AND_DESIGN_RULES.md`、`02_UI_SPEC_T1.1.md`、`03_IMPLEMENTATION_TASK_T1.1.md`、`04_REVIEW_REQUIREMENTS.md` 为准；设计文档复制到 `docs/phase1/` 作为工作副本，原始 v0.1 资料包与 `from chatgpt/` 下 v0.2 包均保持只读。
2. 文案纪律：全部可见文案集中在 `src/content/copy.ts`；每句只承担命名 / 操作 / 状态 / 内容功能；不添加副标题、口号、重复解释；无历史数据时首页省略「上次讲到」区域；`/stories` 恒为空状态「还没有故事」，不写死虚构故事。
3. 交谈页静态边界：状态显示「准备开始」而非「正在听」；两条对话文本为布局示意数据，集中在 `src/mocks/t11.ts`，组件输出 `data-mock="true"` 并在报告说明；暂停/结束按钮 `disabled`；陪护人入口按钮 `disabled`，避免无响应的空跳转。
4. 字号与控件：页面标题 26px、关键问题/主入口文字 27px、状态 25px、正文 22px、次要必要信息 17–19px；主要按钮 72px（390×844），较矮视口（≤700px 高）交谈页控制区收紧至 64px，仍高于 56px 下限。
5. 环境限制适配（不改变业务语义）：工作区安全删除策略在 SMB 盘上无法删除目录（回收站操作失败），因此：Vite `cacheDir` 指向 `os.tmpdir()`；Vitest `fsModuleCache: false`；Playwright `outputDir` 指向 `os.tmpdir()`；`vite.config.ts` 使用 `build.emptyOutDir: false` 并在构建前用 `fs.unlinkSync` 只清理 dist 内旧文件。以上均为开发/测试工具配置，不影响构建产物。
6. 测试：新增 `@playwright/test@1.66.1`（devDependency，仅测试用）；浏览器二进制按 Gate 1 要求放 Z 盘 `memoir-web/.cache/ms-playwright`（约 1 GB，`.cache/` 已忽略）。

## 2026-12-29 T1.1 UI 有限修订（ChatGPT 审核决定）

1. 依据：`from chatgpt/WorkBuddy_T1.1_UI修订任务包/02_UI审核决定/T1.1_UI_REVIEW_DECISIONS.md`（工作副本 `docs/phase1/T1.1_UI_REVIEW_DECISIONS.md`）。结论为「工程截图采集通过；T1.1 UI 有条件不通过」，只做三项有限修订，不扩展。
2. 正在讲述页：删除两条示意对话与对话卡片、删除禁用「暂停」「结束」按钮；保留标题「正在讲述」、返回入口、「准备开始」与静态麦克风视觉；对话区域保持空白。示意对话数据文件 `src/mocks/t11.ts` 已删除。
3. 陪护人页：删除「进入陪护人端」按钮与重复区块标题「陪护人入口」；仅保留页头标题「陪护人」与一行状态说明「回忆录管理功能尚未开放。」。
4. 首页与我的故事页不改；重新截图哈希与原图一致作为佐证。
5. 保留未引用基础组件 `ConversationTranscriptBlock.vue`、`PrimaryActionButton.vue` 供后续任务复用；`src/mocks/` 为空目录（空目录不入 Git）。
6. 截图：本轮重拍 8 张到 `docs/reports/screenshots/T1.1_REVISION/`，原 `T1.1/`、`T1.1_REVIEW/` 未覆盖。

## 2026-12-29 T1.2 交谈状态机实现决策（ChatGPT 任务包）

1. 依据：`from chatgpt/WorkBuddy_T1.2_交谈状态机任务包/`（`T1.2_交谈状态机规范.md`、`WORKBUDDY_AI提示词.md`、`T1.2_验收清单.md`）；规范与验收清单工作副本放 `docs/phase1/`，原任务包只读。
2. 实现位置：`frontend/src/domain/conversation/`（`types.ts` / `transition.ts` / `index.ts`），纯函数 `transitionConversation(state, event)`，不依赖 Vue/DOM/网络/定时器；未引入 Pinia 或新依赖；未接入任何页面。
3. 类型：状态为 11 分支只读 discriminated union；事件 17 种；转换结果 `{accepted:true, previous, state, eventType}` 或 `{accepted:false, previous, state(同一引用), eventType, reason:{code,message}}`；拒绝码 `TERMINAL_STATE` / `INVALID_TRANSITION` / `UNKNOWN_EVENT`。
4. 规范解读约定（待 ChatGPT 审核确认）：`USER_INPUT_STARTED` 仅 `listening` 合法并保持 `listening`；`AI_RESPONSE_STARTED` 仅 `processing` 合法并保持；`ending` 下重复 `END` 幂等保持 `ending`；失败事件仅活动状态（5 个）合法，`ready`/`paused`/`recoverable_error` 收到 `FATAL_FAILURE` 拒绝；`RECOVERY_FAILED` 的 `error` 可选，缺省沿用原错误上下文。
5. 测试：`frontend/tests/conversation-state-machine.spec.ts` 33 个用例（含 11×17 全量转换矩阵、终态保护、打断两步、暂停恢复、错误恢复、不可变性、未知事件防御）。
6. 验证：type-check 0；Vitest 5 文件 43 用例通过；build 通过且产物与上一轮同名同大小；未配置 lint；`git diff --check` 0（仓库 0 提交）；未改 T1.1 页面/文案/配置/依赖/后端/路由。

## 2026-12-29 T1.3.1 交谈页交互设计与接口契约核对（文档轮，待审核）

1. 依据：本轮 T1.3.1 任务说明（交谈页交互设计与接口契约核对）；结合 `docs/PRD.md`、`docs/UX_UI_SPEC.md`、`docs/ARCHITECTURE.md`、`docs/API_SPEC.md`、`docs/design/T1.2_CONVERSATION_STATE_MACHINE.md` 与当前仓库代码只读核对。
2. 性质：只读核对 + 文档编写，**未修改任何业务代码、UI、状态机、配置、依赖、数据库、测试或截图**；未请求麦克风；未连接语音服务；未运行测试/构建。
3. 正式文档：`docs/design/T1.3_CONVERSATION_INTERACTION_CONTRACT.md`（14 节）；报告：`docs/reports/REVIEW_REPORT_T1.3.1_2026-12-29.md`（12 节）。
4. 已确认并写入契约的产品规则：底部操作方案 A（仅暂停/结束，无独立打断按钮）；三个大阶段（尚未开始 / 正在交谈 / 暂停异常结束）；11 状态 UI 映射初稿；17 事件中仅 `START`、`PAUSE`、`RESUME`、`END` 可由 UI 经控制器发起；打断为 `USER_INTERRUPTED`（本地立即停播）→ `INTERRUPT_CONFIRMED`（服务端确认后回 `listening`）两步，本地停止 ≠ 服务端停止；点击开始后才允许申请麦克风；不后台录音；刷新不伪造实时状态；不无条件重放。
5. 当前实现核对结论：交谈页为静态页（「准备开始」+ 静态麦克风 + 空对话区，无按钮/生命周期/状态机引用）；状态机 11 状态/17 事件已实现但未接线；无控制器、无音频适配器、无后端语音代理/豆包适配/实时通道/持久化；后端仅 `GET /health`。
6. 待 ChatGPT 决定（Q1—Q14，详见设计文档 §14）：开始入口与文案（Q1/Q2）；可恢复错误「重试」无对应事件（Q3）；`ending` 关闭超时（Q4）；权限申请/保存状态作为辅助提示（Q5/Q6）；刷新/切后台（Q7）；自动重连（Q8）；T1.3.2 是否允许明确标识的演示模式（Q9）；T1.3 文字展示是否独立拆任务（Q10）；打断期间采集与转写归属（Q11）；保存失败提示（Q12）；暂停是否释放麦克风（Q13）；VAD 归属（Q14）。
7. 任务拆分建议：T1.3.2 本地交互（控制器 + 11 状态 UI + 方案 A 底部操作 + 错误/恢复 UI + 清理 + 测试替身）；T1.3.3 浏览器麦克风适配器（权限/采集/播放/本地停止/设备错误映射，不接豆包）；豆包与后端语音代理留阶段 3。审核通过前不开始 T1.3.2/T1.3.3。
8. 后续：ChatGPT 已审核通过 T1.3.1 设计核对，并作出 Q1—Q14 正式决定；以上第 6 项 Q1—Q14 已全部关闭并落档，见下一节。

## 2026-12-29 T1.3.1 审核决定落档（Q1—Q14 已确定，文档修订）

1. 依据：ChatGPT 对 T1.3.1 交互设计文档与验收报告的审核决定（设计核对通过；Q1—Q14 正式决定）。本轮为文档修订，**不开始 T1.3.2，不修改任何业务代码、状态机、UI、配置、依赖、数据库或测试**；不请求麦克风、不连接豆包、不运行可能覆盖截图的测试。
2. 修订文件：
   - `docs/design/T1.3_CONVERSATION_INTERACTION_CONTRACT.md` 升级为 v1.1（新增修订记录；第 2—10 节按决定更新；第 14 节由「待确认问题」改为「Q1—Q14 正式决定（已落档）」；第 13 节锁定 T1.3.2 范围并明确 T1.3.3/T1.3.4 范围与依赖）。
   - `docs/TASKS.md`（T1.3 拆分为 T1.3.1—T1.3.4 记录；T1.3.1 修订完成待确认；T1.3.2—T1.3.4 待授权）。
   - `docs/CHANGELOG.md`（追加本轮修订条目）。
   - 新增修订报告 `docs/reports/REVIEW_REPORT_T1.3.1_REVISION_2026-12-29.md`；交付 ZIP `docs/reports/deliverables/T1.3.1_REVISION_DECISIONS_FOR_CHATGPT.zip`。
3. 正式决定落档要点：
   - Q1：首页保留「开始讲述」入口（只进入交谈页）；交谈页 `ready` 必须有「开始讲述」按钮；点击后才发 `START` 并申请麦克风权限；进入/加载/预加载不申请麦克风。
   - Q2：11 状态正式文案：`ready` 开始讲述、`connecting` 正在准备、`listening` 正在听您讲、`processing` 正在整理您的话、`speaking` 正在回应、`interrupted` 优先听您讲、`paused` 已暂停、`ending` 正在结束、`ended` 已结束、`recoverable_error` 暂时没有连接好、`fatal_error` 暂时无法继续；错误状态按具体原因提供下一步说明。
   - Q3：不增加 `RETRY` 事件；重试为 `ConversationController` 命令，结果通过 `RECOVERY_SUCCEEDED` / `RECOVERY_FAILED` 反馈；不修改 11 状态 / 17 事件。
   - Q4：本地资源释放不等待后端；远端关闭设超时；超时后允许本地结束避免永久停留 `ending`；独立记录 `remote_close_confirmed` 等关闭结果（不写入 `ConversationState`）；远端未确认不得显示服务器已关闭；本地结束不等于保存成功；不新增状态/不修改状态机。
   - Q5：权限申请阶段用 `connecting` + 辅助提示「请允许使用麦克风」；不新增状态；权限拒绝/设备缺失/占用 → `recoverable_error`；浏览器不支持/非安全上下文 → `fatal_error`。
   - Q6/Q12：保存中/已保存/保存失败为独立辅助反馈，不进入 11 状态，由真实持久化结果驱动；保存失败必须提示并提供「重新保存」入口，不得伪装成功，不改变 `ended` 终态。
   - Q7：刷新后回 `ready`，不自动申请权限/连接/播放；切后台立即停止采集并暂停会话，回前台由老人点击恢复；不后台录音。
   - Q8：不静默自动重连，由老人点击「重试」；恢复中显示「正在准备」或相应错误；未连接前不显示聆听。
   - Q9：正式页面禁止模拟真实语音状态；测试替身仅限测试代码；演示模式须明确标注「演示模式」且不与正式流程混合；不得用定时器/假数据驱动正式页面 11 状态。
   - Q10：对话文字展示单独拆为 T1.3.4；T1.3.2 不承担完整对话文字展示。
   - Q11：打断期间采集/转写归属留阶段 3 核对豆包官方协议后决定；本地立即停止 AI 播放、服务端确认后才回 `listening` 的规则不变。
   - Q13：暂停时释放麦克风轨道，恢复时重新获取；权限/设备失败按既定错误规则处理。
   - Q14：自然停顿优先由语音服务或适配器判断；不新增「思考中」状态；短暂停顿不得触发结束；VAD 只判断一段输入是否结束。
4. T1.3.2 范围锁定：只实现 `ConversationController`、状态机接线、开始讲述、暂停、恢复、结束、重试、11 状态 UI、方案 A 底部操作、错误提示、防重复操作、生命周期清理、测试；不实现真实麦克风采集、真实音频播放、豆包连接、后端语音代理、持久化、真实转写、完整双方对话文字展示、真实打断检测。无真实适配器时正式页面不得假装已连接/正在聆听，必须如实进入 `recoverable_error` 并显示「暂时没有连接好」+「语音功能尚未接入，请稍后再试。」（建议错误码 `VOICE_ADAPTER_UNAVAILABLE`）。
5. T1.3.3 范围：`BrowserAudioAdapter`（权限/采集/播放/本地停止/暂停释放与恢复获取麦克风/设备错误映射/资源释放/测试；不接豆包、不做服务端打断确认与持久化）。T1.3.4 范围：双方对话文字展示（老人文字、AI 文字、时间顺序、滚动、识别不确定标注、来源关联；由真实转写数据驱动，不生成转写、不写死对话）。
6. 状态：T1.3.1 修订已落档，等待 ChatGPT 确认修订；T1.3.2 / T1.3.3 / T1.3.4 尚未授权，不自行开始。

## 2026-12-29 T1.3.2 交谈页本地交互实现（待审核）

1. 依据：正式授权的 T1.3.2-1 任务指令；设计契约 `docs/design/T1.3_CONVERSATION_INTERACTION_CONTRACT.md`（实现后升级 v1.2）。只实现本地交互，不接真实语音能力；**未修改状态机文件**（`types.ts` / `transition.ts` / `index.ts`）、未申请麦克风、未调用 `getUserMedia`、未采集/播放音频、未连接豆包或后端语音服务、未新增后端 API、未改数据库/依赖/首页 UI。
2. 控制器：`frontend/src/controllers/conversation/ConversationController.ts` 持有 `shallowRef<ConversationState>`，`dispatch()` 是唯一调用 `transitionConversation` 的地方；命令 `start/pause/resume/end/retryRecovery/resave`；`handleAdapterEvent()` 仅接收适配器事实事件；被拒绝的转换只记入 `rejectedTransitions`，不改变界面状态。未引入 Pinia。
3. 适配器契约：`ConversationAdapter`（`connect` / `pauseCapture?` / `releaseLocalResources` / `closeRemoteSession?`）仅为类型契约；生产默认 `createUnavailableVoiceAdapter()` 不申请麦克风、不连接服务，`connect()` 通过 0ms 异步边界如实 reject `VOICE_ADAPTER_UNAVAILABLE`，`releaseLocalResources()` 为 0ms 异步空操作，不提供 `closeRemoteSession`。该异步边界只用于让 `connecting` / `ending` 作为真实过渡状态渲染，不使用假数据、延时动画或测试接口；e2e 使用 Playwright 虚拟时钟冻结 0ms 宏任务采集过渡态截图。
4. 结束流程（Q4 补充，已写入设计契约 v1.2）：本地释放与远端关闭并发，本地不等待远端；无远端关闭接口时记录 `remote_close_requested=false`、`close_outcome='not_requested'`；有接口时设置超时，确认 → `remote_confirmed`，超时或请求拒绝 → `remote_timeout`；本地释放完成且 `close_outcome` 为三值之一 → `CLOSED` → `ended`，不因无后端永远停在 `ending`，不伪造远端确认，不把本地结束当保存成功；超时后迟到确认只更新 `remote_close_confirmed=true`，`close_outcome` 保持 `remote_timeout`，不回滚 `ended`。`SessionCloseRecord.close_outcome` 在远端请求处理中可为 `null`，进入 `ended` 时必须为三值之一。本轮无真实音频资源，`local_resources_released=true` 仅表示控制器本地清理步骤完成，不代表释放过真实麦克风。
5. 重试（Q3）：`retryRecovery()` 为控制器命令，无 `RETRY` 事件；仅在 `recoverable_error` 可用；成功 → `RECOVERY_SUCCEEDED` → `connecting` → `CONNECTED` → `listening`；失败 → `RECOVERY_FAILED` → `fatal_error`；无真实适配器时如实失败，不进入 `listening`。
6. 保存反馈（Q6/Q12）：`SaveStatus = idle | saving | saved | failed` 独立于状态机；仅当注入真实持久化接口时在 `ended` 后驱动 saving/saved/failed 与「重新保存」，不改变 `ended`；生产无持久化，恒为 `idle`，不显示「已保存」。
7. 文案与 UI：`copy.ts` 实现 11 状态正式主文案（逐字）、辅助提示、按钮文案、错误码→原因+下一步文案、保存反馈文案；`ConversationView.vue` 由 `controller.state` 驱动（`data-status`），方案 A 底部操作，`ending` 无按钮，无独立打断按钮，无 mock 对话，静态麦克风视觉无动画；生产默认适配器下可达 ready/connecting/recoverable_error/paused（切后台）/ending/ended/fatal_error，`listening`/`processing`/`speaking`/`interrupted` 仅通过测试替身驱动覆盖。
8. 生命周期：`visibilitychange` hidden → 通知适配器停止采集；活动状态 `PAUSE` → `paused`；visible 不自动恢复；`pagehide` / `onBeforeRouteLeave` → 非终态 `END` + 本地释放 + 关闭流程；`onBeforeUnmount` 移除监听、幂等 `dispose()` 并清理远端超时定时器；卸载后适配器迟到事件被忽略；本地释放完成属于内部关闭流程，可在卸载后补齐 `SessionCloseRecord` 并进入 `ended`，不再驱动界面；刷新后新控制器从 `ready` 开始。
9. 测试：新增 `frontend/tests/conversation-controller.spec.ts` 22 例、`frontend/tests/conversation-page.spec.ts` 18 例；更新 `frontend/tests/pages.spec.ts`；更新 `e2e/t11.spec.ts`、`e2e/t11-metrics.spec.ts` 适配新 ready 页并把回归输出改到 `T1.3.2/regression/`（不覆盖 T1.1 截图）；新增 `e2e/t13.spec.ts`（七状态截图 + 首页入口/刷新/不申请麦克风）；`playwright.config.ts` 增加 `desktop-1280x800` 工程。测试替身仅存在于测试文件。
10. 验证：type-check 0；Vitest 7 文件 83 用例通过；build 通过（68 modules，1.41s）；Playwright 60 用例通过（35.2s）；21 张新截图到 `docs/reports/screenshots/T1.3.2/`；`T1.1_REVISION/` 10 文件 SHA-256 未变。
11. 文档：设计契约升级 v1.2；更新 `TASKS.md`（T1.3.2 待审核，T1.3.3/T1.3.4 待授权）、`CHANGELOG.md`；新增报告 `docs/reports/REVIEW_REPORT_T1.3.2_2026-12-29.md` 与 ZIP `docs/reports/deliverables/T1.3.2_LOCAL_INTERACTION_FOR_CHATGPT.zip`。状态：**待 ChatGPT 审核**；不开始 T1.3.3/T1.3.4。

## 2026-12-29 T1.3.2-3 ChatGPT 审核意见与生命周期修订（待复审）

1. 依据：ChatGPT 对 T1.3.2 第一轮实现的审核结论（整体符合要求，但发现两个生命周期风险），授权仅修正该两项，不扩展功能、不开始 T1.3.3；状态机 11 状态 / 17 事件保持冻结未改动。
2. **本地释放失败不得伪装成功**：原 `startLocalRelease()` 的同步抛错与 Promise reject 均进入成功 `finish()`，会把 `local_resources_released` 写为 `true` 并可能发 `CLOSED` → `ended`。修订后 `SessionCloseRecord` 新增 `local_release_status: 'pending' | 'succeeded' | 'failed'`、`local_release_failed: boolean`、`local_release_error_code: string | null`（归一化错误码，仅内部诊断，不向老人显示）。只有 `adapter.releaseLocalResources()` 明确成功（同步返回或 Promise resolve）才写 `local_resources_released = true` 与 `local_resources_released_at`；同步抛错或 reject 只写失败三字段，不写成功字段，不发 `CLOSED`，不进入 `ended`，不触发保存；远端 `not_requested` 与本地释放失败分字段表达，不互相冒充。
3. **本地释放失败后的安全退出策略与设计冲突上报**：现有 11 状态中 `ending` 只能经 `CLOSED` 离开，而指令禁止伪造 `CLOSED`、禁止新增状态/事件，故状态机无法安全表达释放失败终态——此设计冲突按指令上报 ChatGPT。本轮采用不伪造状态的安全退出：失败时尽力再发一次 `pauseCapture()` 停止采集指令，并在 `ending` 状态下仅显示既有的「返回首页」入口（`CONVERSATION_ACTIONS.backHome`，不新增状态/文案/样式）；不显示「已结束」「已保存」、不显示技术错误码、不宣称释放成功。当前没有真实麦克风轨道（生产适配器未调用 `getUserMedia`），因此不会出现后台麦克风持续运行；T1.3.3 接入真实适配器后，轨道强制停止须由适配器幂等释放保证，属后续风险。
4. **UI 控制器生命周期与会话关闭流程生命周期分离**：新增无 Vue 依赖的 `frontend/src/controllers/conversation/ConversationCloseTask.ts` 承接本地释放与远端关闭（含超时定时器）。`ConversationController.dispose()` 只标记 UI 侧 `disposed`（停止命令与迟到适配器事件响应，不驱动已销毁页面），**不再清除远端关闭超时、不再忽略已启动的远端确认/超时/请求失败**；独立 `SessionCloseRecord` 继续完整收尾（含超时后迟到确认只补记 `remote_close_confirmed`）。关闭结果不调用状态机、不触发保存、不更新组件 UI；任务内单次启动与结果确定标记防止重复释放、重复远端请求与迟到结果污染。
5. 验证：控制器测试 22 → 31 例、交谈页组件测试 18 → 19 例（含释放失败安全退出 UI），新增覆盖本地释放成功/同步抛错/Promise reject/不伪造 CLOSED/安全退出/重复清理，以及页面销毁前已发起远端关闭、销毁后远端确认/超时/请求失败/迟到确认/不驱动 UI/不重复请求/记录完成；type-check 0、Vitest 7 文件 93 用例通过、Playwright 60 用例通过、build 通过（69 modules，1.86s）。
6. 文档与交付：设计契约升级 v1.3（§5.1、§5.2、§10.3、§11、§12、§13.2 与修订记录）；更新 `TASKS.md`、`CHANGELOG.md`；新增 `docs/reports/REVIEW_REPORT_T1.3.2_REVISION_2026-12-29.md` 与单一交付 ZIP `docs/reports/deliverables/T1.3.2_REVISION_FOR_CHATGPT.zip`。状态：**待 ChatGPT 复审**；未开始 T1.3.3/T1.3.4。

## 2026-12-29 T1.3.2-5 远端关闭请求失败与等待超时区分（待复审）

1. 依据：ChatGPT 代码审核发现 `ConversationCloseTask.ts` 将远端关闭请求 Promise 被拒绝（请求失败）错误记录为远端超时；本轮授权仅修正该区分，不扩展功能、不修改状态机、不开始 T1.3.3。
2. 字段定义：`SessionCloseRecord` 新增 `remote_close_failed: boolean`（保留原有字段），`SessionCloseOutcome` 增加 `'remote_failed'`，形成四值枚举 `remote_confirmed` / `remote_timeout` / `remote_failed` / `not_requested`。四情况组合：按时确认 `true/false/false/remote_confirmed`；等待超时 `false/true/false/remote_timeout`；请求失败 `false/false/true/remote_failed`；未提供远端接口 `false/false/false/not_requested`（依次为 `remote_close_confirmed`、`remote_close_timed_out`、`remote_close_failed`、`close_outcome`）。
3. 关闭任务规则：请求 Promise reject 或同步抛错统一记 `remote_failed`，不得设 `remote_close_timed_out = true`，并清除尚未触发的超时定时器（不得再次修改记录或重复触发完成回调）；等待超时定时器先触发才记 `remote_timeout`（`remote_close_failed = false`）；超时后迟到确认只补记 `remote_close_confirmed = true`，不得把 `close_outcome` 从 `remote_timeout` 改为 `remote_confirmed`；单次启动与结果确定标记防止重复远端请求与重复完成回调。
4. 与本地释放/状态机边界：远端请求失败是已确定的远端关闭结果，不把远端请求失败误认为本地资源释放失败；本地释放成功且远端结果为四者之一时仍按既有规则发 `CLOSED` → `ended`；本地释放失败时即使远端结果已确定也不得伪造 `CLOSED`。11 状态 / 17 事件与 `CLOSED` 转换规则完全未改。
5. 验证：控制器测试 31 → 39 例（新增 8 例覆盖 Promise reject、同步抛错、真正超时、正常确认、超时后迟到确认、失败后清定时器与单次回调、销毁后失败记录完成、本地释放失败不伪造 CLOSED，并同步更新既有断言）；type-check 0；Vitest 7 文件 101 用例通过（36.32s）；Playwright 60 用例通过（34.3s）；build 通过（69 modules，1.37s）。
6. 文档与交付：设计契约升级 v1.4，同步更新 `TASKS.md`、`CHANGELOG.md`；新增 `docs/reports/REVIEW_REPORT_T1.3.2_REMOTE_FAILURE_REVISION_2026-12-29.md` 与单一 ZIP `docs/reports/deliverables/T1.3.2_REMOTE_FAILURE_REVISION_FOR_CHATGPT.zip`。状态：**待 ChatGPT 复审**；未开始 T1.3.3。

## 2026-12-29 T1.3.3-1 浏览器真实麦克风适配器实现（待复审）

1. 依据：负责人正式授权 T1.3.3-1，范围仅限浏览器本地麦克风权限、采集与音轨释放生命周期；不接豆包、不上传/保存音频、不识别、不播放 AI 语音、不做后端语音代理或 T1.3.4。
2. 接口核对结论：现有 `ConversationAdapter`（`connect` / `pauseCapture?` / `releaseLocalResources` / `closeRemoteSession?`）已满足真实麦克风生命周期，**无需修改**状态机（11 状态 / 17 事件）、`ConversationController` 或 `ConversationCloseTask`；`unavailableAdapter.ts` 保留供 T1.3.2 测试与历史对照。
3. 新增与接线：新增 `frontend/src/controllers/conversation/BrowserVoiceAdapter.ts`（`MicrophoneCaptureError`、`mapMicrophoneError`、`BrowserVoiceAdapter`、`createBrowserVoiceAdapter`），`index.ts` 导出；`ConversationView.vue` 生产默认适配器由 `createUnavailableVoiceAdapter()` 切换为 `createBrowserVoiceAdapter()`，仅测试可通过 props 注入控制器。
4. 权限与采集：只有点击「开始讲述」（或恢复/重试）后才调用 `navigator.mediaDevices.getUserMedia({ audio: true })`；已有活流不重复创建；权限申请阶段保持 `connecting` + 「请允许使用麦克风」，真正返回至少一条音轨后才 `CONNECTED` → `listening`；空音轨流记 `MIC_CAPTURE_FAILED`。
5. 错误映射：`NotAllowedError`/`PermissionDeniedError`/`SecurityError` → `MIC_PERMISSION_DENIED`；`NotFoundError`/`DevicesNotFoundError` → `MIC_NOT_FOUND`；`NotReadableError`/`TrackStartError` → `MIC_BUSY`；`OverconstrainedError`/`ConstraintNotSatisfiedError`/`AbortError`/`TypeError` → `MIC_CAPTURE_FAILED`；能力缺失 → `MIC_UNSUPPORTED`；非安全上下文 → `INSECURE_CONTEXT`；其他 → `MIC_UNKNOWN_ERROR` 并保留 `DOMException.name: message` 诊断，绝不猜测为网络错误。
6. 音轨释放：暂停（`pauseCapture`）、切后台、结束（`releaseLocalResources`）、`pagehide` / 路由离开均停止全部 `MediaStreamTrack` 并清空 `MediaStream` 与音轨引用，幂等；恢复重新 `getUserMedia`，绝不复用已停止音轨；任一 `track.stop()` 抛错则继续尝试停止其余音轨并如实抛出，由 `ConversationCloseTask` 记 `local_release_failed`，不伪造释放成功或 `CLOSED`。T1.3.2-5 的 `remote_failed` / `remote_timeout` / 迟到确认语义保持不回归。
7. 测试与环境适配：新增 `tests/browser-voice-adapter.spec.ts` 18 例、更新 `tests/conversation-page.spec.ts` 为 20 例；新增 `tests/setup.ts` 仅模拟 jsdom 缺失的 `isSecureContext`（真实非安全上下文由显式注入 `isSecureContext: false` 用例覆盖）；e2e 新增 `e2e/micStub.ts`（仅测试代码）与 `e2e/t133.spec.ts` 11 例，`t13.spec.ts` 改为 T1.3.2 状态回归；`playwright.config.ts` 采用完整 Chromium（`channel: 'chromium'`）+ `--use-fake-device-for-media-stream` 以支持真实 `getUserMedia` 音轨，不使用自动授权 UI 参数。
8. 验证：type-check 0；Vitest 8 文件 120 用例通过；Playwright 4 文件 × 3 视口 90 用例通过（含真实 Chromium 权限授予/拒绝、授权成功、拒绝、无设备、暂停停轨、恢复重建音轨、结束与页面离开停轨、本地释放失败安全退出）；build 通过（70 modules，1.45s）。截图在 `docs/reports/screenshots/T1.3.3/`，未覆盖 T1.3.2 / T1.1_REVISION。
9. 文档与交付：设计契约升级 v1.5，同步更新 `DECISIONS.md`、`CHANGELOG.md`、`TASKS.md`；新增报告 `docs/reports/REVIEW_REPORT_T1.3.3_2026-12-29.md` 与单一 ZIP `docs/reports/deliverables/T1.3.3_BROWSER_MICROPHONE_FOR_CHATGPT.zip`。状态：**待 ChatGPT 复审**；真实手机浏览器权限/设备验证须由用户在实际设备上完成，不声称已实测；未开始豆包接入与 T1.3.4。

## 2026-12-29 T1.3.3-3 麦克风异步授权生命周期缺陷修订（待复审）

1. 依据：ChatGPT 复审 T1.3.3 发现异步授权生命周期缺陷——`getUserMedia` 尚未返回时用户点击暂停/结束/离开页面/切后台/销毁控制器，旧请求迟到成功后仍会写回 `stream`/`tracks` 并保持音轨 live，且旧请求可覆盖新请求状态。本轮仅修订该生命周期缺陷，不扩展功能、不修改状态机（11 状态 / 17 事件）、不改 UI 文案与方案 A 底部操作、不新增依赖、不开始 T1.3.4。
2. 适配器机制（`BrowserVoiceAdapter.ts`）：新增 `connectRequestToken` 请求标识——每次 `connect()` 创建独立 token；`pauseCapture()` 与 `releaseLocalResources()` 递增 token 使所有未完成的旧请求失效；旧请求迟到成功时立即停止返回流中的全部音轨（`stopTracksBestEffort` 逐轨容错，某条 `stop()` 抛错仍继续停止其余音轨）并以 `StaleConnectError` 拒绝，不写回 `stream`/`tracks`、不覆盖当前有效状态、不重新打开麦克风或恢复采集；旧请求迟到失败同样以 `StaleConnectError` 拒绝，不向调用方抛出旧错误、不产生错误事件；多次并发 `connect()` 时旧请求不得覆盖新请求（新请求的 `connect()` 入口递增 token 即取代旧请求）；新增 `invalidatePendingRequests()` 仅使在途请求失效、不触碰已持有音轨（供控制器在暂停后立即恢复时调用）。
3. 控制器机制（`ConversationController.ts`）：`start`/`resume`/`retryRecovery` 各自持有独立操作标识（`connectAttemptToken` 令牌域）；`pause()`、`handleVisibilityChange(true)`、`end()`、`leavePage()`（经 `end()`）、`dispose()` 使相关旧操作失效（`connectAttemptToken += 1`，`pause`/后台/`end` 同时清除 `recoveryInFlight`）；`beginConnect()` 发起新连接前通知适配器使旧在途请求失效；只有当前有效操作才能派发 `CONNECTED` 或连接失败事件（`FATAL_FAILURE`/`RECOVERABLE_FAILURE`/`RECOVERY_FAILED`）；已结束（`ended`）或已销毁（`disposed`）会话不被迟到回调改变状态；暂停后立即恢复时旧请求不得干扰新请求。保持现有架构，最小必要修改，未新增接口成员（适配器失效通知为可选运行时检测，不改变 `ConversationAdapter` 契约）。
4. 新增测试：`browser-voice-adapter.spec.ts` 新增 13 例（Deferred Promise 真实模拟授权未返回：正常异步授权进入 listening；授权未返回时暂停/结束/离开页面/切后台/销毁；暂停后立即恢复逆序返回；恢复后再暂停逆序返回；两次并发 `connect()` 逆序返回；旧请求迟到失败（新连接进行中/已暂停）被丢弃；迟到成功遇某条 `track.stop()` 抛错仍停止其余音轨；失效后重复暂停/释放幂等不二次停止迟到流）；`conversation-controller.spec.ts` 新增 5 例（重试被切后台/结束/销毁/暂停失效后迟到成功与失败均被丢弃；开始连接在途时结束；两次连接逆序返回只有当前操作派发 `CONNECTED`）。未删除任何既有测试、未放宽任何断言。
5. 验证：`npm.cmd run type-check` 0；Vitest 8 文件 138 用例通过（120 既有 + 18 新增）；Playwright 4 文件 × 3 视口 90 用例通过；`npm.cmd run build` 通过（70 modules）。四项全部通过。
6. 文档与交付：设计契约升级 v1.6（修订记录、§8.4、§9.3、§10.1、§10.2、§11、§12 #23、§13.3），同步更新 `CHANGELOG.md`、`TASKS.md`；新增报告 `docs/reports/REVIEW_REPORT_T1.3.3_REVISION_2026-12-29.md`、修订 ZIP 与修订版 ChatGPT 审核材料 Markdown（上传 GitHub 新修订目录，不覆盖 `T1.3.3-review/`、原 ZIP 与原 Release）。状态：**待 ChatGPT 复审**；不自行宣布通过，未开始 T1.3.4 或后续工作。

## 2026-12-29 T1.3.4 交谈页文字展示基础能力实现（待复审）

1. 依据：ChatGPT 正式授权的 T1.3.4 任务书《T1.3.4｜交谈页文字展示基础能力》，范围仅限「文字展示基础能力」；**未修改状态机（11 状态 / 17 事件）、未修改 `ConversationController` 与 `BrowserVoiceAdapter`、未接豆包/后端语音代理、未做语音识别/音频播放/VAD/实时双工、未做消息持久化、未加登录账号、未新增运行时依赖**。
2. 与原有 T1.3.4 条目的关系核对（无冲突，可继续开发）：`docs/TASKS.md` L22 与本节第 5 条记录的 T1.3.4 范围为「老人文字、AI 文字、时间顺序、滚动、识别不确定标注、来源关联；由真实转写数据驱动」。本次任务书是其中的**基础能力子集**（消息类型、展示组件、页面接入、预留接口），**未否定**识别不确定标注与来源关联两项后续要求，也未扩大范围。因此：识别不确定标注与来源关联（会话 ID、转写段落 ID、说话人、时间戳、识别状态）**留待后续轮次**，本轮不实现但不取消。
3. 消息数据类型：新增 `frontend/src/types/conversation-message.ts`——`ConversationSpeaker`（`'elder' | 'assistant'`）、`ConversationMessage`（`id` / `speaker` / `text` / 可选 `createdAt`）、`ConversationMessageSource`（`getMessages()`，为后续真实数据源预留的接口）、`CONVERSATION_SPEAKER_LABELS`（老人端固定称呼「我」/「小助手」）。消息必须带稳定标识与文字内容；**不生成转写、不改写原始文字**。
4. 展示组件：改造既有 `frontend/src/components/ConversationTranscriptBlock.vue`（补 `data-speaker` 属性、`white-space: pre-wrap` 保留多段换行、`overflow-wrap: anywhere` + `word-break: break-word` 防止长文本溢出）；新增 `frontend/src/components/ConversationMessages.vue`——按传入顺序渲染 `<ol>` 列表，老人消息靠左（白色卡片 `--color-surface` + 边框）、AI 消息靠右（浅绿卡片 `--color-ai-soft`），颜色 + 位置 + 说话人标签三重区分；容器 `overflow-y: auto` 独立滚动，`overscroll-behavior: contain`；**仅当用户位于底部时才自动跟随新消息**，用户上滑查看历史时不被打断（滚动监听 + 24px 容差判定）。
5. 页面接入：`ConversationView.vue` 新增可选 `messages` prop（**仅测试可注入；生产页面不传**），对话区渲染 `<ConversationMessages :messages="messages" />`；`messages` 缺省时为空数组，对话区保持空白，**不伪造用户讲述内容、不伪造 AI 回复、不放入演示性质的虚构对话**；`.conversation__transcript` 改为 flex 列容器，底部操作（开始讲述/暂停/结束）位置与可点击性不受影响。
6. 测试夹具（仅测试路径）：新增 `frontend/src/views/test/ConversationMessagesFixtureView.vue` 与路由 `/__t134__/conversation-messages`，用于在「有消息」前提下验证排序、视觉区分、长文本换行、滚动与自动跟随、不遮挡底部操作。夹具数据只存在于该测试页面，**正式页面无任何入口**；生产交谈页在无数据来源时仍为空白。（**2026-12-30 更正**：初版实际将该路由直接加入正式路由数组，会被打包进生产构建；已由 T1.3.4-REVISION-01 改为仅 `import.meta.env.DEV` 下注册，生产构建不注册、不打包。）
7. 测试：新增 `frontend/tests/conversation-messages.spec.ts` 6 例；`frontend/tests/conversation-page.spec.ts` 20 → 22 例（新增「无消息时保持空白」「注入消息后按顺序展示且底部操作可用」）；`frontend/tests/pages.spec.ts` 补断言；新增 `frontend/e2e/t134.spec.ts` 6 例 × 3 视口 = 18 例；既有 `e2e/t13.spec.ts` 与 `e2e/t11-metrics.spec.ts` 中 `transcriptChildCount === 0` 改为 `transcriptMessageCount === 0` + `transcriptBlockCount === 0`（**语义不放宽**：仍要求无消息项、无消息文本块、无 mock、对话区文字长度为 0）。未删除任何既有测试、未放宽任何既有断言。
8. 验证：type-check 0；Vitest 9 文件 146 例通过（138 既有 + 8 新增）；build 通过（80 modules，2.03s）；Playwright 5 文件 × 3 视口 108 例通过（4.0m）。截图在 `docs/reports/screenshots/T1.3.4/`（6 张，未覆盖 T1.3.3 / T1.3.2 / T1.1_REVISION）。
9. 文档与交付：设计契约升级 v1.7（§13.4 补充本轮基础能力实现范围与后续待办）；同步更新 `TASKS.md`、`CHANGELOG.md`；新增报告 `docs/reports/REVIEW_REPORT_T1.3.4_2026-12-29.md` 与交付目录 `T1.3.4-review/`（上传 GitHub 新目录，**不覆盖** `T1.3.3-review/` 与 `T1.3.3-revision-verification/`）。状态：**待 ChatGPT 复审**；不自行宣布通过，不开始 T1.3.5 或后续工作。

## 2026-12-30 T1.3.4-REVISION-01 移除生产环境中的测试夹具路由（待复审）

1. 依据：ChatGPT 对 T1.3.4 的独立复审发现 `frontend/src/router/index.ts` 将 `/__t134__/conversation-messages` 直接加入正式路由数组，虽无导航入口但可直接访问且可能被打包进生产构建，与原报告「测试夹具不进入生产构建产物」的声明不一致。本轮仅修订该路由注册方式，不扩大范围。
2. 实现方式：使用项目已有的 Vite 环境判断方式 `import.meta.env.DEV`（项目已使用 `import.meta.env.VITE_API_BASE_URL`）。正式 `routes: RouteRecordRaw[]` 数组只保留 4 条生产路由；测试夹具路由在 `if (import.meta.env.DEV) { routes.push(...) }` 中注册，不是导航层隐藏。Vite 生产构建静态替换为 `false`，该分支与夹具页动态 import 一并消除；不新增依赖。
3. 范围边界：未修改正式交谈页功能、`ConversationMessages.vue`、`ConversationTranscriptBlock.vue`、`ConversationView.vue`、`types/conversation-message.ts`、状态机（11 状态 / 17 事件）、`ConversationController`、`BrowserVoiceAdapter`、`ConversationCloseTask`、底部操作方案 A 与文案；未删除或削弱原有组件测试与 Playwright 测试；测试夹具页源码保留。
4. 验证：`vue-tsc --noEmit` 0 errors；Vitest 9 文件 146 例通过；`vite build` 通过（77 modules，1.59s，较修订前少 3 个模块）；Playwright 5 文件 × 3 视口 108 例通过（4.4m），开发环境夹具页测试全部通过。
5. 生产环境实证：`frontend/dist/` 15 个文件中夹具路径、路由名、标题、组件名、夹具样式与夹具长文本均 0 命中；`vite preview` + 真实 Chromium 访问 `/__t134__/conversation-messages` 为空白页（0 条消息项、无夹具按钮），访问 `/conversation` 正常（`data-status="ready"`、对话区空白、0 条消息项）。
6. 文档与交付：如实更正 `docs/reports/REVIEW_REPORT_T1.3.4_2026-12-29.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`、`docs/TASKS.md` 中关于测试夹具路由的初版表述；新增修订报告 `docs/reports/REVIEW_REPORT_T1.3.4_REVISION_01_2026-12-30.md` 与修订 ZIP `docs/reports/deliverables/T1.3.4-revision-01_FOR_CHATGPT.zip`；GitHub 新增目录 `T1.3.4-revision-01/`，不覆盖原 `T1.3.4-review/` 与初版 ZIP。状态：**待 ChatGPT 复审**；不自行宣布通过，不开始其他开发任务。

## 2026-12-30 T3.1 豆包全双工实时语音接入技术核实与实施准备（待复审）

1. 依据：T3.1 任务书（路线 A 已获准进入真实语音接入阶段；T1.3.3、T1.3.4 及修订已完成复审）。本轮职责为工程实施负责人：核实火山引擎官方文档三项 URL、核实现有工程、设计真实语音链路、完成不产生费用的准备；**只做核实、方案设计与不产生费用的准备，不购买/开通/创建付费资源、不消耗额度、不把 API Key 写入前端/代码/GitHub/报告/聊天**。
2. 官方核实结论（2026-12-30）：推荐模型/接口为**豆包实时语音模型 3.0（Seeduplex）实时对话协议**，`wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue`，`session.model` 固定 `1.2.6.1`；鉴权采用**新版 `X-Api-Key`**（豆包语音控制台 > API Key 管理），响应头 `X-Tt-Logid`；旧版三头鉴权（`X-Api-App-ID` / `X-Api-Access-Key` / `X-Api-Resource-Id`）与旧版 O2.0 二进制协议（`1.2.1.1`/`2.2.0.0`、StartSession/FinishSession）明确不再默认使用、不得把旧示例当新版直接用。另有 Doubao-Seed-Realtime-1.0（`1.3.0.0`，含视频，0.2 元/分钟语音）作为备选，本轮不选。
3. 协议要点（已写入 `backend/app/services/voice/doubao_protocol.py`）：纯 JSON 文本帧，一帧一事件，音频 Base64 内嵌；上行音频 PCM 单声道 16000 Hz int16 小端，20 ms 分包 640 字节，按实时节奏发送（人声 RMS −31.7～−23.9 dBFS、峰值 ≤ −1；背景噪声 ≤ −50 dBFS）；下行音频 `pcm_s16le` 24000 Hz（官方默认 `ogg_opus`，为便于浏览器直接播放选 `pcm_s16le`）；`voice` 必选（示例 `zh_female_vv_jupiter_bigtts`），`speed`/`loudness` ∈ [−50,100]；事件 `session.create/update/close`、`input_audio_buffer.append/commit`、`input_audio_mute.commit`、`input_audio_unmute.commit`、`conversation.item.create`、`response.cancel`；下行 `session.created/updated/closed`、`conversation.item.input_audio_transcription.started/delta/completed/failed`、`response.output_text.delta/done`、`response.output_audio.started/delta/done`、`response.done/canceled`、`conversation.item.added/retrieved/deleted`、`error`。
4. 资源与错误：关闭须先发 `session.close` 收到 `session.closed` 再断 WebSocket，否则 `ContextCanceled`（`55000001`）；关闭麦克风须发 `input_audio_mute.commit`、恢复发 `input_audio_unmute.commit`；超过 10 分钟无交互服务端释放（`45000003`）；错误分类 `42000020` 配置参数（4xx，fatal 不重试）、`45000003` 空闲释放（recoverable）、`50000000` AudioQueryError、`55000001` ServerError/ContextCanceled/InvalidSpeaker/ExceededConcurrentDurationLimit（reconnect）、`50700000` stream recv timeout、`52000022` AudioChatError、`52000035` S2SQueryConnectError（5xx 统一重连）、未知可恢复；限流 Seeduplex QPM 60 / TPM 100000（按 AppID/项目维度）；按 token 计费：输入-文本 10、输入-音频 80、输入-文本 cached 5、输入-音频 cached 5、输出-文本 80、输出-音频 300 元/百万 token，1 秒输入≈6.25 token、1 秒输出≈25 token，10 分钟会话估算约 2.06 元（≈0.21 元/分钟，估算非报价，免费额度数值未公开）。（**2026-12-30 T3.1-REVISION-01 更正**：`55000001`+`InvalidSpeaker` 应为 fatal、`50000000`+`found unknown escape character` 应为 fatal、`ExceededConcurrentDurationLimit` 改为 recoverable；免费试用额度官方已列明为 100 万 token / 半年 / 控制台【试用】领取；10 分钟会话估算更正为约 ¥2.11——识别返回文字属输出 Token。以本文件 T3.1-REVISION-01 条目为准。）
5. 推荐架构：**后端代理 + 浏览器 WebSocket JSON 桥接 + 后端 `websockets` 直连豆包**——浏览器不接触 API Key，后端 `DOUBAO_API_KEY` 仅从本机 `.env` 读取；浏览器经 `/api/v1/voice/realtime` 发送 `session.start/audio.append/response.cancel/session.pause/session.resume/session.end` 文本帧（`frontend/src/types/voice-bridge.ts`），后端转发为豆包事件并回传 `session.created/transcript.*/assistant.text.*/assistant.audio.*/response.canceled/session.closed/error`；上行采集 AudioWorklet 48k→16k 重采样 + Int16 + 640 字节 20 ms 帧，下行 `AudioContext(24000)` 播放队列与立即停播；`vite.config.ts` `/api` 代理**必须补 `ws: true`**；`backend/requirements.txt` 在 T3.2 显式锁定 `websockets`（`.venv` 已随 `uvicorn[standard]` 存在）。**不修改状态机（11 状态 / 17 事件）、`ConversationController`、`BrowserVoiceAdapter` 已审核实现**；`RealtimeVoiceAdapter` 组合 `BrowserVoiceAdapter` 麦克风生命周期实现既有 `ConversationAdapter` 契约；打断沿用设计契约 §6 两步语义（本地立即停播 `USER_INTERRUPTED` → `response.cancel` 收到 `response.canceled` 后 `INTERRUPT_CONFIRMED` 回 `listening`），不静默重连、不重放（§9），关闭四态不变（§10）。
6. 不产生费用的准备工作（本轮实际完成）：新增 `backend/app/services/voice/doubao_protocol.py`（协议常量、事件构造/解析、`PcmFrameSplitter` 20 ms 分帧、`classify_error`）、`backend/tests/test_doubao_protocol.py`（16 例离线测试）、`frontend/src/types/voice-bridge.ts`（仅类型与常量，无运行时逻辑/网络代码）；更新 `.env.example` 豆包占位为新版 `DOUBAO_API_KEY` / `DOUBAO_MODEL=1.2.6.1` / `DOUBAO_VOICE` 注释（仍未生效、无真实密钥）。**未修改任何已审核代码，未新增依赖。**
7. 验证：后端 `pytest tests\test_doubao_protocol.py -q` 16 passed（0.24s）、后端全量 19 passed；前端 `vue-tsc --noEmit` 0；Vitest 9 文件 146 例通过；未运行 Playwright（未改前端运行时行为）。**本轮费用 0 元；未调用任何真实豆包 API、未开通/购买任何收费服务。**
8. 交付与后续：报告 `docs/reports/REVIEW_REPORT_T3.1_2026-12-30.md`（15 节，含官方核实、模型与接口、开通条件、费用依据、工程复用、架构与数据流、音频方案、事件映射、打断、错误恢复、T3.2-1—T3.2-6 拆分、用户账号操作、11 条风险、实际验证输出、声明）；交付 ZIP `docs/reports/deliverables/T3.1-review_FOR_CHATGPT.zip`。T3.2 实施顺序：后端桥接与豆包客户端（离线 mock）→ 前端采集/播放 → `RealtimeVoiceAdapter` → 控制器/页面接线 → 本地 mock 联调与（**先报告预计费用并经用户确认后**）短会话真实联调 → 文档交付。状态：**待 ChatGPT 复审**；不自行宣布通过，不开始 T3.2。

## 2026-12-30 T3.1-REVISION-01 独立复审意见修订（待复审）

1. 依据：ChatGPT 对 `T3.1-review` 交付包的独立复审意见——整体技术路线通过，但三项需修正（① 豆包错误码分类不完整；② 免费试用额度信息不准确；③ 10 分钟会话成本估算分类错误），并补充 T3.2 安全实施要求。本轮**只修订该四项，不重做 T3.1，不修改已审核通过的状态机、控制器、麦克风适配器、交谈页与任何前端文件，不开始 T3.2**。
2. 错误码分类修订（唯一修改源码 `backend/app/services/voice/doubao_protocol.py`）：`classify_error()` 由「只看错误码范围」改为「错误码 + message 关键词」组合判断，按顺序：`45000003` → `recoverable`；`42000020` → `fatal`；关键词细分——`InvalidSpeaker` → `fatal`（音色配置错误，检查 `session.audio.output.voice` 与账号音色权限）、`found unknown escape character` → `fatal`（提示词/instructions 非法转义，大小写不敏感）、`ContextCanceled` → `reconnect`（未先 `session.close` 即断开，修正关闭顺序）、`ExceededConcurrentDurationLimit` → `recoverable`（账号配额限制，自动重连无意义；复审允许 reconnect 或可恢复，按实际含义取可恢复）；其余 4xx → `fatal`；其余 5xx（无上述关键词的 `50000000`/`55000001` 及 `50700000`/`52000022`/`52000035`）→ `reconnect`；未知 → `recoverable`。新增常量 `ERROR_INVALID_SPEAKER_KEYWORD`、`ERROR_UNKNOWN_ESCAPE_KEYWORD`。**明确：分类只表达处置语义，不代表自动重试策略；不得把服务端错误自动无限重试；不静默重连（Q8），`reconnect`/`recoverable` 均由老人看到 `recoverable_error` 后点击「重试」触发一次重建，`fatal` 不提供重试。**（**2026-12-30 T3.1-REVISION-02 更正**：REVISION-01 的实现存在关键词跨错误码误判与 4xx 优先级错误；最终规则为「错误码优先、关键词只在专属错误码下生效、无错误码不凭关键词分类」，见下文 T3.1-REVISION-02 条目。）
3. 免费试用额度更正（报告 §3、§4.1）：按官方《计费概述》`billing-overview`（2026-12-30 复核）——**豆包端到端实时语音大模型免费试用额度 100 万 token（不区分输入输出）、有效期半年**；**需在豆包语音控制台对应服务页面点击【试用】按钮主动领取**（「免费试用及服务开通等操作均需手动前往豆包语音控制台开启」）；「试用额度在额度用尽、试用到期或服务开通为正式版后失效」；「试用额度的用量、可使用范围、有效期等详情以控制台领取页面显示为准」。计费概述表：该模型「预付费：不支持；后付费：支持（小时结）」，「开通正式版即生效」。**正式版与试用版计费状态不同；不得建议用户为了测试而直接开通正式付费版本；不得购买资源包（除用户单独授权外）。** 原报告「页面未列出具体免费额度数值」的表述已如实更正。
4. 费用估算更正（报告 §4.2）：**语音识别返回的文字属于输出 Token**，原报告按「输入-文本」单价计算有误，改为「输出-文本」80 元/百万 token。10 分钟会话示例（老人说话 5 分钟、AI 说话 4 分钟、老人转写约 750 token、AI 回复文字约 1200 token）：输入音频 1,875 token × 80 = **¥0.150**；输出音频 6,000 token × 300 = **¥1.800**；AI 回复文字 1,200 token × 80 = **¥0.096**；语音识别返回文字 750 token × 80 = **¥0.060**；**合计约 ¥2.11 / 10 分钟（≈¥0.21/分钟）**。说明：估算非报价；系统提示词与上下文也可能产生 token 费用；实际折算与账单以平台为准；免费试用额度可抵扣范围与余额以控制台为准。
5. T3.2 安全验收要求（报告 §11.1 与 §13 风险 12—15，**本轮只写入计划，不实现**）：S1 WebSocket 必须实施 Origin 白名单校验；S2 不得认为 FastAPI CORS 中间件自动保护了 WebSocket；S3 本地开发限制后端监听范围（默认 `127.0.0.1`）；S4 HTTPS 前端须通过 `wss://` 连接；S5 后端暴露到局域网或公网必须设计适当的短期会话授权；S6 限制单连接消息大小、连接数量与异常频率；S7 不记录 API Key、音频内容和老人转写正文；S8 API Key 始终只存在于后端。以上为 T3.2 必须执行的安全验收要求。
6. 测试与验证：`backend/tests/test_doubao_protocol.py` 新增 6 例（InvalidSpeaker→fatal、unknown escape character→fatal 含大小写、ContextCanceled→reconnect、ExceededConcurrentDurationLimit→recoverable、普通 5xx→reconnect、错误码与关键词组合判断含无错误码/无关 message/4xx 优先/未知），并将既有并发超限断言由 reconnect 更正为 recoverable；其余 16 例保留。后端协议测试 16 → **22 passed**（0.22s）、后端全量 19 → **25 passed**（2.07s）。前端本轮零改动，未重复运行类型检查/单测（上一轮 0 errors / 9 文件 146 例仍有效）；未跑 Playwright、未跑构建。**本轮费用 0 元。**
7. 交付：报告 `docs/reports/REVIEW_REPORT_T3.1_2026-12-30.md` 新增 §0 修订记录并更正 §1.1/§1.2/§3/§4.1/§4.2/§10.1/§12/§13/§14/§15；新增 `docs/reports/T3.1_REVISION_01_COMMAND_OUTPUT.txt`；同步更新 `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`；按 2026-12-30 新交付规则（用户同意「本地不用留 ZIP」）推送到 GitHub 公开仓库 `weolaoshi/memoir-review-deliveries` 的 `T3.1-revision-01/` 目录，不覆盖 `T3.1-review/`；代码提交私有仓库 `weolaoshi/memoir-web`。状态：**待 ChatGPT 复审**；不自行宣布通过，不开始 T3.2。

## 2026-12-30 T3.1-REVISION-02 错误分类逻辑最终修正（待复审）

1. 依据：ChatGPT 独立读取 `T3.1-revision-01` 后的复审结论「需再修订」，唯一阻断问题：`classify_error()` 虽声称「错误码 + message 关键词」组合判断，但实际实现仍存在**关键词跨错误码误判**（如 `50000000` + `InvalidSpeaker` 被判 fatal、无错误码时仅凭关键词被判 fatal/reconnect）与 **4xx 优先级错误**（关键词判断排在 4xx 范围判断之前，`40000010` + `ContextCanceled` 可能被覆盖）。本轮**只修正错误分类、补充反向测试、清理旧文档摘要**；不得开始 T3.2；不得修改前端、状态机、`ConversationController`、`BrowserVoiceAdapter`；**不得修改费用、免费额度与已通过的 S1—S8 安全要求**。
2. 最终分类规则（严格按以下顺序，已写入 `classify_error()`）：
   1. `code == 45000003` → `recoverable`（超过 10 分钟无交互被释放；45000003 落在 4xxxxxxx 数值区间内，必须先判）；
   2. 已知 4xx（`40000000 <= code < 50000000`）→ `fatal`（**优先级高于所有 message 关键词**：`40000010` + `ContextCanceled` 仍 fatal；`42000020` + `ExceededConcurrentDurationLimit` 仍 fatal）；
   3. 仅当 `code == 55000001` 检查专属关键词：`InvalidSpeaker` → `fatal`；`ContextCanceled` → `reconnect`；`ExceededConcurrentDurationLimit` → `recoverable`；其他 message → `reconnect`；
   4. 仅当 `code == 50000000` 检查专属关键词：`found unknown escape character`（大小写不敏感）→ `fatal`；其他 message → `reconnect`；
   5. 其他已知 5xx（`50000000 <= code < 60000000`，如 `50700000` / `52000022` / `52000035`）→ `reconnect`；
   6. 无错误码或未知错误 → `recoverable`（**不得在无错误码时仅凭关键词分类为 fatal 或 reconnect**）。
   明确禁止：无错误码凭关键词分类；`50000000` 的 `InvalidSpeaker` 触发 fatal；`55000001` 的 `unknown escape` 触发 fatal；其他 4xx 被关键词覆盖；错误码与关键词不匹配时使用特殊关键词分类。
3. 产品原则保留：分类只表达处置语义；**不自动重试、不静默重连**；`reconnect`/`recoverable` 均由老人看到 `recoverable_error` 后点击「重试」，**每次点击只触发一次重建**；`fatal` 不提供重试。
4. 代码修订（唯一修改源码 `backend/app/services/voice/doubao_protocol.py`）：将关键词判断从「全局先判」改为在 `code == 55000001` / `code == 50000000` 分支内判；4xx 范围判断提前到关键词之前（`45000003` 仍最先）；无错误码分支不再检查任何关键词；常量 `ERROR_INVALID_SPEAKER_KEYWORD`、`ERROR_UNKNOWN_ESCAPE_KEYWORD` 保留。
5. 测试修订（`backend/tests/test_doubao_protocol.py`）：新增 5 组反向测试——A `test_classify_error_matching_code_and_keyword_combinations`（正确组合）、B `test_classify_error_mismatched_code_and_keyword_ignores_special_keyword`（不匹配：`50000000`+`InvalidSpeaker` → reconnect、`55000001`+`unknown escape` → reconnect、两者 + 普通错误 → reconnect）、C `test_classify_error_4xx_priority_over_message_keywords`（4xx 优先）、D `test_classify_error_without_code_never_uses_keywords`（无错误码全部 recoverable）、E `test_classify_error_baseline_categories_unchanged`（原有正常分类）。**调整 1 个既有用例期望并说明原因**：REVISION-01 的 `test_classify_error_keywords_do_not_depend_on_code_only` 断言「无错误码时强关键词仍按 fatal/reconnect 分类」，与最终规则冲突，已改名为 `test_classify_error_keywords_require_matching_code` 并将该 4 条断言改为 `recoverable`，其余断言保留。未删除任何测试、未放宽其他断言（其余 21 例原样保留）。协议测试 22 → **27 passed**（0.23s）；后端全量 25 → **30 passed**（1.95s）。
6. 文档清理：报告 `docs/reports/REVIEW_REPORT_T3.1_2026-12-30.md` 新增 §0.4 修订记录；§5.2 旧摘要「4xx 致命 / 5xx 重连 / 45000003 可恢复 / 未知可恢复」改为准确反映最终规则的说明；§1.2/§10.1 规则描述收紧；§14/§15 更新。**§4 费用与免费额度、§11.1/§13 的 S1—S8 安全要求未改动。** 同步更新 `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md` 并对旧摘要补更正说明。
7. 验证与交付：前端未改未重跑（`frontend/**` 零改动）；未运行 Playwright 与构建；**本轮费用 0 元、未调用真实豆包 API、未开通/购买任何服务、未写入任何 API Key**。新增 `docs/reports/T3.1_REVISION_02_COMMAND_OUTPUT.txt`、`docs/reports/T3.1_REVISION_02_CODE_DIFF.patch`；按新交付规则推送到 GitHub 公开仓库 `weolaoshi/memoir-review-deliveries` 的独立目录 `T3.1-revision-02/`（不覆盖 `T3.1-review/` 与 `T3.1-revision-01/`，不生成本地 ZIP）；代码提交私有 `weolaoshi/memoir-web`。状态：**待 ChatGPT 复审**；不自行宣布通过，不开始 T3.2。

## 2026-12-30 T3 批次二：真实通信链路（合并原 T3.2 + T3.3）（待复审）

1. 依据：「路线 A｜批次二正式开发指令」（T3.1 与 T3.1-REVISION-02 已正式通过后授权）。**本轮未调用真实豆包 API、未产生费用（0 元）、未开通/购买任何服务、未上传 API Key、未修改状态机/`ConversationController`/`BrowserVoiceAdapter`、未新增第三方依赖、未开始批次三。**
2. 架构落地：`VOICE_PROVIDER=mock` 为默认（进程内模拟、不联网不产生费用），真实豆包须显式 `VOICE_PROVIDER=doubao` 且配置 `DOUBAO_API_KEY`；后端 `DoubaoRealtimeClient`（`websockets`，`X-Api-Key` + `X-Tt-Logid`，`session.model=1.2.6.1`，`session.create → session.created`，`session.close → session.closed → 断开`，`classify_doubao_error()` 直接复用 T3.1-REVISION-02 的 `classify_error()` 且不改规则）；`Settings.doubao_api_key` 为 `SecretStr`，仅后端读取。
3. 桥接协议：`POST /api/v1/voice/session-token` 签发短期令牌（响应 `{sessionId, token, expiresAt, maxUses}`）；`WS /api/v1/voice/realtime` 首条消息必须为 `session.start{requestId, token, sessionId}`，随后 `audio.append / response.cancel / session.pause / session.resume / session.end`；下行 `session.created / transcript.* / assistant.text.* / assistant.audio.* / response.canceled / session.closed / error`；`frontend/src/types/voice-bridge.ts` 同步补字段（仅类型）；`vite.config.ts` `/api` 代理补 `ws: true`。下行事件字段按候选键兼容读取（`delta/text`、`transcript/text`、`item_id/itemId/item.id`、`error.code/message` 或顶层），真实联调后固化。
4. 关闭与异常语义：正常结束 `session.end → session.close → session.closed → 回 session.closed → 关闭 1000`；关闭未确认不伪造 `session.closed`，下发 `VOICE_UPSTREAM_CLOSE_UNCONFIRMED`（recoverable）并关闭 1011；上游主动 `session.closed` 直接转发并关闭 1000（不重复发 `session.close`）；浏览器异常断开时后端兜底 `session.close` 等 `session.closed` 后关闭上游；上游错误按 `classify_error` 分类转发 `error` 后优雅关闭上游并关闭 1011；空闲超时（默认 900s）发 `VOICE_SESSION_IDLE_TIMEOUT` 后优雅关闭；**不自动重试、不静默重连**（`reconnect`/`recoverable` 由老人点「重试」触发一次全新会话，`fatal` 不重试）。
5. 安全实现（S1—S8）：S1/S2 Origin 白名单在令牌端点与 WS 端点内显式校验（`accept` 之前；缺失/非白名单/含 `*` 一律拒绝，fail closed），不依赖 `CORSMiddleware`；S3 后端默认仅监听 `127.0.0.1:8000`（uvicorn 默认，`.env.example` 与报告写明局域网联调须显式开启）；S4 HTTPS 前端须用 `wss://`（前端桥接客户端属批次三，类型文件与报告已约定）；S5 短期会话令牌：HMAC-SHA256 `v1.<payload>.<sig>`，`exp` 默认 120s、`max_uses` 默认 1、绑定 `sid` 与签发 `Origin`、锁内一次性消耗，仅通过首条 WS 消息传输（不进 URL/日志），签名密钥 `VOICE_SESSION_SECRET` 留空时进程内随机；S6 消息 UTF-8 字节上限 16384、全局并发连接 8、单连接令牌桶 100 条/秒突发 200、令牌签发 20/分/IP、认证失败 10/分/IP；S7 日志仅记录事件类型/字节数/错误码/logid/session id/关闭码与原因枚举，`websockets` 库日志提升至 WARNING（避免 DEBUG 打印帧负载），错误响应为固定内部诊断文案；S8 `SecretStr` 脱敏，`X-Api-Key` 仅发往豆包，令牌响应/桥接消息/前端源码与构建产物均无 Key。
6. 附带修复：`backend/alembic/env.py` 的 `fileConfig(config.config_file_name)` 改为 `fileConfig(config.config_file_name, disable_existing_loggers=False)`——默认 `True` 会在同进程执行迁移后禁用已存在的 `app.*` 日志器，导致语音桥接诊断日志丢失（在全量测试中暴露）。
7. 测试与验证：新增 `backend/tests/test_doubao_client.py`（11 例，本地回环 mock WS 服务器）、`test_voice_bridge.py`（24 例，端到端双向转发/异常/关闭/限流/连接数/mock 模式）、`test_voice_security.py`（17 例，Origin/令牌/认证限流/日志与响应不泄露 Key/前端无 Key 引用），辅助 `tests/mock_doubao_server.py`；后端全量 **82 passed**（既有 30 例回归通过，连续 4 次稳定）；前端 `vue-tsc --noEmit` 0、Vitest 9 文件 146 例通过、`vite build` 通过；未跑 Playwright。**本轮费用 0 元。**
8. 交付：新增报告 `docs/reports/REVIEW_REPORT_T3_BATCH_02_2026-12-30.md`、`docs/reports/T3_BATCH_02_COMMAND_OUTPUT.txt`、`docs/reports/T3_BATCH_02_CODE_DIFF.patch`；同步更新 `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`、`docs/API_SPEC.md`、`.env.example`；按 2026-12-30 交付规则推送到 GitHub 公开仓库 `weolaoshi/memoir-review-deliveries` 的 `T3-batch-02/` 目录（不覆盖既有目录，不生成本地 ZIP）；代码提交私有 `weolaoshi/memoir-web`。状态：**待 ChatGPT 独立复审**；不自行宣布通过，不开始批次三。

## 2026-12-30 T3-batch-02-REVISION-01 豆包客户端创建失败时的连接清理修复（待复审）

1. 依据：ChatGPT 独立代码复审 `T3-batch-02` 发现阻断问题——`backend/app/services/voice/doubao_client.py` 的 `DoubaoRealtimeClient.open()` 中，「`session.created` 缺少有效 session ID」与「`session.create` 阶段收到 `session.closed`」两种异常进入 `except DoubaoClientError: raise`，未清理已建立的 WebSocket；`run_bridge()` 捕获异常后仅关闭浏览器连接，导致豆包客户端连接遗留。本轮**只修复创建阶段失败的连接清理，不扩大范围**；不改 `doubao_protocol.py`、`classify_error()`、状态机、`ConversationController`、`BrowserVoiceAdapter`、`session_auth.py`、S1—S8 既有设计；不调用真实豆包 API、费用 0 元、不开始批次三。
2. 修复方式：将创建阶段拆出为 `_create_session()`（事件解析与错误分类逐行不变，仅去掉 `error` 分支内单独的 `abort()`）；`open()` 在连接建立后对 `DoubaoClientError` / `asyncio.TimeoutError` / `ProtocolError` / `ConnectionClosed` / `BaseException` 统一执行 `await self._abort_quietly()` 后再按原规则抛出或映射异常。新增 `_abort_quietly()` 调用幂等 `abort()` 并吞掉清理自身异常，保证清理失败不覆盖原始创建异常；`abort()` / `_finish_close()` 不发送 `session.close`、不伪造 `session.closed`，只设置 `_closed=True` 并关闭 WebSocket。
3. 语义保证：保留原始异常类型与错误码（`DOUBAO_SESSION_ID_MISSING`、`DOUBAO_CLOSED_DURING_CREATE`、`DOUBAO_SEND_FAILED`、`DOUBAO_NOT_CONNECTED`、`DoubaoServerError.disposition` 等），不把具体错误合并成同一种；创建失败后 `close_gracefully()` 返回 `confirmed=False, reason="already_closed"`；正常创建与 `session.close → session.closed → 断开` 不受影响。
4. 测试与验证：`backend/tests/test_doubao_client.py` 仅新增 11 例（A 缺 session ID / B 创建阶段 `session.closed` / C 发送失败、服务端错误分类 3 例、协议错误、超时、未预期接收异常、清理异常不覆盖原始异常 / D 正常创建回归），既有 11 例零改动；修复前基线（临时恢复 `HEAD`）4 个针对性新测试全部失败，修复后客户端 22 passed、后端全量 **93 passed**（连续 2 次稳定），`git diff --check` 0。确认连接清理成功：客户端 `_closed=True` 且服务端观察到 WebSocket 关闭，失败路径均未发送 `session.close`。
5. 交付：新增 `docs/reports/REVIEW_REPORT_T3_BATCH_02_REVISION_01_2026-12-30.md`、`T3_BATCH_02_REVISION_01_COMMAND_OUTPUT.txt`、`T3_BATCH_02_REVISION_01_CODE_DIFF.patch`，更新 `docs/TASKS.md`、`docs/DECISIONS.md`、`docs/CHANGELOG.md`；代码提交私有 `weolaoshi/memoir-web`，复审材料推送到公开 `weolaoshi/memoir-review-deliveries` 的新目录 `T3-batch-02-revision-01/`（不覆盖 `T3-batch-02/`，不生成本地 ZIP）。状态：**待 ChatGPT 独立复审**；不自行宣布通过，不开始批次三。

## 2026-12-30 T3-BATCH-03-PLAN-REVISION-02 六项正式技术裁决与三个交付门组织（待复审）

1. 依据：ChatGPT 对 `docs/T3-BATCH-03-PLAN.md` 正式作出的六项技术裁决，以及将原六个子任务合并为三个交付门的组织决定。本轮**仅修订规划与必要的项目决策/任务文档**，代码基线仍为私有仓库 `382eb11`；未修改任何业务代码、测试代码、依赖或锁文件、运行配置，未调用真实豆包 API，未配置或上传真实 API Key，未开通付费服务，费用 0 元，未开始交付门一/二/三编码。
2. **裁决 1 空闲超时**：以 `backend/app/services/voice/bridge.py` 真实行为为准——发送 `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` 后关闭 WebSocket，**不保证发送 `session.closed`**；决定在后续交付门一同步修正 `docs/API_SPEC.md` §5 描述，不修改后端业务行为；前端必须同时兼容 `error` 与 WebSocket close，不能依赖一定收到 `session.closed`。本轮未改 `docs/API_SPEC.md` 与后端源码。
3. **裁决 2 前端错误码归一**：以服务端返回 `category` 为优先依据——`fatal → FATAL_FAILURE`、`recoverable`/`reconnect → RECOVERABLE_FAILURE`；已知后端错误码映射到现有 `CONVERSATION_ERROR_CODES` 及老人易理解的中文文案；优先复用现有枚举，不为每个后端错误码新增一套前端枚举；不向老人直接展示技术错误码；**不修改状态机状态和事件定义**。
4. **裁决 3 两类 `sessionId` 严格区分**：`session.start.sessionId` 是 `vs_` 开头的令牌绑定会话 ID（前端保存为 `bridgeSessionId`）；`session.created.sessionId` 是豆包上游会话 ID（前端保存为 `upstreamSessionId`）。禁止混用，重建会话时分别管理。
5. **裁决 4 暂停与恢复**：短暂停留原会话；暂停时停止麦克风采集与本地播放并发送 `session.pause`；恢复时重新获取麦克风并发送 `session.resume`；设置**可配置的 8 分钟保守暂停上限**，超过上限后恢复时重新签发令牌、创建新 WebSocket 与新上游会话。**明确注明：8 分钟是本项目的保守产品策略，不是豆包官方精确失效时间**；不得假定 `input_audio_mute/unmute.commit` 可无限期保活；不得在暂停期间持续录音。
6. **裁决 5 远端关闭超时**：**不修改 `ConversationCloseTask` 全局默认值 3000ms**；仅在 `ConversationView` 创建 `ConversationController` 时显式传入 `remoteCloseTimeoutMs = 5000`。正常结束必须等待真实 `session.closed`；超时如实记录 `remote_timeout`；不得伪造远端关闭确认，不得为进入 `ended` 伪造 `CLOSED`。
7. **裁决 6（Q11）AI 播报期间老人打断**：采用「本地 VAD 及时触发 + 上游 `response.canceled` 确认完成」两步方案。AI `speaking` 期间本地 VAD 检测到用户开口（须连续音频帧/持续时间阈值，避免环境噪声与扬声器回声误触发）：第一步立即停止本地 AI 播放、清空待播队列、派发 `USER_INTERRUPTED` → `interrupted`，并发送 `response.cancel`；第二步只有收到服务端 `response.canceled` 后派发 `INTERRUPT_CONFIRMED` → `listening`。不得只等 `transcript.started` 才停止播放，不得把本地停播等同于服务端已取消；超时未收到 `response.canceled` 时如实进入可恢复错误状态，不假装进入 `listening`。归属明确：本地 VAD 负责及时检测与打断，上游服务端事件负责确认取消；上行音频只来自麦克风采集链，绝不取本地 AI 播放输出，老人转写只以服务端 `transcript.*` 为准，打断期间迟到的 `assistant.audio.delta` 直接丢弃。
8. **其他已确认约束**：`assistant.text.delta` 当前无稳定 `itemId`/`responseId`，MVP 使用串行单缓冲、一次只聚合一轮 AI 回复，不扩展后端协议、不宣称支持并发精确归组；音频上行保持 16 kHz/mono/int16 小端/20 ms 640 B、每帧解码后 ≤640 B、按实时节奏发送；下行保持 24 kHz `pcm_s16le`；默认 `VOICE_PROVIDER=mock`；保留 T3.1 新版豆包协议、错误分类与 S1—S8 安全边界，不改状态机、既有控制器转换规则。
9. **三个交付门组织方式**（原六项子任务技术内容不删减，仅调整交付与复审组织）：门一「桥接与上行音频」= 原 `03-1 + 03-2`；门二「下行与完整交谈」= 原 `03-3 + 03-4`；门三「会话生命周期与完整测试」= 原 `03-5 + 03-6`。每门内部完成全部必要测试，不得因合并减少测试覆盖；每门完成后集中提交一次完整证据，等待 ChatGPT 独立代码复审通过后才能进入下一门，不得一次性全部编码完成后再交付。
10. **真实联调授权边界**：三个交付门全部通过复审后，真实豆包 API 联调仍需用户单独授权；领取免费额度、在本机 `.env` 配置 `DOUBAO_API_KEY`、切换 `VOICE_PROVIDER=doubao`、费用确认均由用户本人操作或明确授权。状态：**待 ChatGPT 独立复审与用户正式授权**；三个交付门均未开始编码。

## 2026-12-30 T3-BATCH-03 交付门一：桥接与上行音频实现（待复审）

1. 依据：用户正式授权后按 `docs/T3-BATCH-03-PLAN.md` §C.1 实施门一；**未开始门二/门三，未调用真实豆包 API，未配置真实 API Key，未开通付费服务，费用 0 元，默认保持 `VOICE_PROVIDER=mock`**。
2. 裁决 1 落实：`docs/API_SPEC.md` §5 空闲超时描述已按 `bridge.py::_finalize` 真实行为修正为 `error{VOICE_SESSION_IDLE_TIMEOUT, recoverable}` + `1000`、不发送 `session.closed`；前端 `RealtimeBridgeClient` 同时兼容 `error` 与 WebSocket close，不依赖 `session.closed`；后端业务行为零改动。
3. 裁决 3 落实：`RealtimeBridgeClient` 分别保存 `bridgeSessionId`（`session.start.sessionId`，`vs_` 令牌绑定会话 ID）与 `upstreamSessionId`（`session.created.sessionId`，豆包上游会话 ID），禁止混用。
4. 音频规格：AudioWorklet 将实际采样率重采样至 16 kHz、mono 降混、int16 小端编码、320 采样/20 ms/640 B 分帧；主线程 20 ms 定时器每拍最多派发 1 帧、绝不批量突发；`audio.append` 解码后 1—640 B，与 `bridge.py::decode_audio_frame` 一致。
5. 并行异步失败清理：`startCaptureAndBridge` 统一编排麦克风授权、令牌获取、WebSocket 建连；麦克风成功+令牌失败、令牌成功+WS 建连/`session.start` 失败、异步授权中取消/离页均逐轨释放 MediaStreamTrack、关闭 AudioWorkletNode/AudioContext/WebSocket 并移除全部监听器；不伪造关闭确认。
6. 文档同步：修正 `docs/T3-BATCH-03-PLAN.md` §0 第 3 项 `§D.6→§D.1`、§C.2 `§B.2.4→§B.2 第 4 项`，更新门一状态；更新 `docs/TASKS.md`、`docs/CHANGELOG.md`、`docs/API_SPEC.md` §5。状态：**待 ChatGPT 独立复审**；不自行宣布通过，不进入门二。

## 仍待确认事项（截至 2026-12-30）

- 首次 Git 提交的时机与提交身份（`user.name` / `user.email`）—— 已于 2026-12-30 完成（仅本地仓库配置：`weolaoshi` / `107970873+weolaoshi@users.noreply.github.com`），首次提交 `23fa3ce`（271 文件，阶段 0—1 与 T3.1 准备）。
- 是否配置 Git 远程仓库（如 GitHub）及推送方式 —— 已配置：代码提交私有仓库 `weolaoshi/memoir-web`（main，`origin`）；给 ChatGPT 的复审材料按 2026-12-30 用户同意的新规则，用 git 推送到公开仓库 `weolaoshi/memoir-review-deliveries` 的新目录 `<任务>-review/`（不再生成本地 ZIP），两仓分离。
- 原始音频是否长期留存 —— 按 PRD 属单独决策，当前未默认留存。
- 豆包全双工 API 协议细节 —— 已由 T3.1（2026-12-30）核对官方文档后确定：Seeduplex 实时对话协议 `1.2.6.1`、`X-Api-Key` 新版鉴权、上行 PCM 16 kHz/20 ms/640 B、下行 `pcm_s16le` 24 kHz、`response.cancel` 打断、`session.close → session.closed` 关闭顺序、错误码与计费依据；详见 `docs/reports/REVIEW_REPORT_T3.1_2026-12-30.md` 与上文 T3.1 决策条目。批次二已完成后端桥接与豆包客户端（默认 mock 模式，不联网不产生费用），真实联调（批次三/需用户确认费用）前仍需用户完成账号开通与 Key 配置（用户本人操作，Key 不发给助手/ChatGPT）。
- 阶段 1 正式 UX/UI 设计规范 —— 已由 ChatGPT 设计包 v0.2 提供（工作副本 `docs/phase1/`）；T1.1（含 UI 修订）、T1.2、T1.3.1、T1.3.2、T1.3.3-1 已提交待审核；T1.3.4 已获授权并完成「文字展示基础能力」实现，待 ChatGPT 复审；豆包接入尚未授权。
- 首页「上次讲到」的真实摘要数据来源 —— 阶段 2 接入持久化后确定，当前省略该区域。
- 交谈页示意对话 —— 已按 2026-12-29 UI 审核决定删除（`src/mocks/t11.ts` 移除）；T1.3.4 已接入真实数据驱动的文字展示组件，但**当前无真实转写数据来源**，正式页面对话区仍为空白，待阶段 2/3 接入真实转写与 AI 回复后再呈现内容。
- T1.3.4 后续待办（不在本轮基础能力范围内） —— 识别不确定状态标注、来源关联（会话 ID / 转写段落 ID / 说话人 / 时间戳 / 识别状态）、真实转写与 AI 回复数据源接入，留待后续轮次。
- T1.1 UI 修订后的复审 —— 已重拍 8 张截图至 `docs/reports/screenshots/T1.1_REVISION/` 并打包 `T1.1_REVISION_SCREENSHOTS_FOR_CHATGPT.zip`，等待 ChatGPT 复审。
- T1.2 状态机规范解读约定（见上文第 4 条 5 项）与 T1.2 审核结论 —— 等待 ChatGPT 审核；审核通过前不开始 T1.3。
- T1.3.1 交互设计与接口契约（`docs/design/T1.3_CONVERSATION_INTERACTION_CONTRACT.md`）与 Q1—Q14 —— 已由 ChatGPT 2026-12-29 审核通过并作出正式决定，已落档为文档 v1.1；T1.3.2 实现后升级为 v1.2（新增 `not_requested` 关闭规则），T1.3.2-3 修订后升级为 v1.3（本地释放失败三态与独立关闭任务），T1.3.2-5 修订后升级为 v1.4（远端请求失败与等待超时区分），T1.3.3-1 实现后升级为 v1.5（真实麦克风适配器），T1.3.3-3 修订后升级为 v1.6（异步授权生命周期：适配器请求标识 + 控制器操作标识），T1.3.4 基础能力实现后升级为 v1.7（文字展示基础能力：消息类型、展示组件、页面接入、预留接口）。T1.3.2 及两轮修订、T1.3.3-1 与 T1.3.3-3 已实现待 ChatGPT 复审（含 11 状态无失败终态的设计冲突上报）；T1.3.4 基础能力已实现待 ChatGPT 复审；T3.1 技术核实与实施准备已完成待 ChatGPT 复审，并已按复审意见完成 T3.1-REVISION-01 与 T3.1-REVISION-02（错误分类最终修正，待 ChatGPT 复审）；T3 批次二「真实通信链路（合并原 T3.2 + T3.3）」已按正式授权完成，待 ChatGPT 独立复审（后端全量 82 例通过；未调用真实豆包 API、费用 0 元；未修改状态机/控制器/适配器）。T3-batch-02-REVISION-01（豆包客户端创建失败时的连接清理修复，后端全量 93 例通过、费用 0 元）已按 ChatGPT 复审意见完成并交付，待 ChatGPT 独立复审；`T3-BATCH-03-PLAN-REVISION-02`（六项正式技术裁决与三个交付门组织落实）已完成规划修订并交付，待 ChatGPT 独立复审与用户正式授权；复审通过前不开始 T1.3.5，批次三三个交付门的编码（浏览器采集/播放/`RealtimeVoiceAdapter`/控制器页面接线/真实联调）与 T3.6 未授权。
