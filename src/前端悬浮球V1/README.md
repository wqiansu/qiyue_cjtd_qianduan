# 前端悬浮球V1 · 开发说明（README）

> 面向**开发者 / AI 接手者**的架构说明。给玩家看的使用指南见同目录 [使用文档.md](使用文档.md)。
> 逐轮实施记录以 `git log` 为准，本文件只讲**长期不变的架构与约定**。

## 这是什么

「此间天地」酒馆助手悬浮球 —— 一个挂在 SillyTavern 主页面上的**状态栏 + 平板世界套件**前端。

- **世界观**：现代仙侠 × 高维仙宫 × 日式校园恋爱喜剧的全女性百合日常单元剧（设定原文在 `角色卡工作室/此间天地V2/世界书/`，非本目录）。
- **两大部件**：
  1. **状态栏**（悬浮球展开的窗口）—— 读角色卡 MVU 变量，可视化主角/NPC 的属性、状态、穿着、物品、技能、世界信息；带就地编辑 + 变量审核 + **地点名册 / 云海舆图**（默认按舆图 9 辖区 + 5 高度层分类名册，完整四层交互舆图保留一键切换备用）+ 世界书资产管理 + **顶栏 SFW / NSFW 一键切换与受控范围编辑器**（`modules/nsfw-toggle.ts`）+ 注入台 + 世界终端 + 系统菜单。
  2. **PC 世界终端**（顶栏「世界」按钮 → 樱瓷画境活态平板桌面）—— 左侧活态时空/钱包/舆图/世界脉动与暗账小组件 + 右侧 3 组 Bento 宫格（**15 个零重叠核心应用**）+ 底部轻悬浮 Dock（原微博/最右融入世界论坛，饭饭原生内嵌于美团「探店点评」，喜马拉雅原生内嵌于糖心「听书·哄睡」）；《此间天地V2》角色卡首次打开自动完成世界书映射、33 位仙主通讯录、33 单聊 + 7 群聊与日历/地点初始化（`lib/world/cijian-v2-seed.ts`），同时严格隔离非此间天地角色卡。

## 工程类型（重要）

本目录**只有 `index.ts`，没有顶层 `index.html`** —— 按项目规则（`.agents/skills/tavern-helper-script/SKILL.md`）它是**脚本项目**，不是前端界面项目。

- 状态栏 DOM 不在脚本自己的 iframe 里，而是由 `index.ts` 用 jQuery 挂到**酒馆主页面 `window.parent.document.body`** 上（酒馆助手脚本「独立组件」模式）。
- 样式靠 `@util/script` 的 `teleportStyle()` 把本 iframe `<head>` 的 webpack 注入样式复制到主页面 `<head>`。
- `status-bar.html` 用 `?raw` 导入成字符串，运行时抽 `<body>` 注入面板；它**不是**打包入口 HTML。

## 构建与验证

在**项目根**执行（不是本目录）：

```bash
pnpm build         # 生产打包（production，压缩）——★ 交付产物用这个，与上游教程和 CI 一致
pnpm build:dev     # = webpack --mode development，未压缩，仅本地调试用
pnpm watch         # 开发监听
npx tsc --noEmit -p tsconfig.json   # 类型检查（0 容忍）
pnpm check:cdn     # 校验 prod 产物里的 CDN 具名导入在 CDN 上真实存在（build 之后跑）
```

- **交付产物一律 `pnpm build`（production）**，与上游教程和 CI 一致。
- **两种 mode 对「导入名写错」的容错完全不同，这是 prod 唯一需要提防的地方**：prod 开 `usedExports` → 逐名导入 `import{A as t,…}` → 浏览器在**模块解析期**校验具名 export，缺一个直接 SyntaxError，**整个模块一行都不执行**；dev 出命名空间导入 `import * as NS`，缺名只是 `undefined`，运行时防御能兜住。所以「缺个图标只掉一个图标」只在 dev 成立，**改 CDN 外部依赖的导入名后必须跑一次 `pnpm build` + `pnpm check:cdn` 并实测导入**。
- **两种 mode 都走 transpileOnly，不报「漏 export」类错误**；抽取模块 / 改 export 后**必须**另跑 `tsc --noEmit` 查 TS2305/TS2306。
- 产物是单个 `dist/前端悬浮球V1/index.js`。未连接浏览器时由用户导入；已连接并配置本地导入、允许监听后可实时测试。生产版本仍需独立构建，并按 `node scripts/verify-floating-v1-release-gate.cjs` 全量门禁验收。
- 远程导入（需先 `git push` 触发 CI 重打包，仓库 `wqiansu/qiyue_cjtd_qianduan`）：
  ```js
  import 'https://testingcf.jsdelivr.net/gh/wqiansu/qiyue_cjtd_qianduan@main/dist/%E5%89%8D%E7%AB%AF%E6%82%AC%E6%B5%AE%E7%90%83V1/index.js';
  ```

## 依赖打包策略

webpack 把大部分包**外部化到未锁版本的 CDN**（`webpack.config.ts` 的 externals）：`https://testingcf.jsdelivr.net/npm/${request}/+esm`。名字含 `vue`/`pixi`/`react` 的包才进 bundle（DefinePlugin 能剥掉 Vue 编译期 flag），其余走裸 CDN。

- **运行要求**：外部依赖由 `webpack.config.ts` 统一声明；修改依赖导入后必须执行生产构建和 CDN 检查。
- **推论**：本项目**不用 pinia**（`index.ts` 只 `createApp(Shell)`，无 `.use()`），尽管项目规则模板推荐 pinia。状态一律走自研 localStorage store（见下）。

## 目录结构

```text
src/前端悬浮球V1/
├── index.ts               # 脚本入口：$(()=>{ createApp(Shell) 挂到 parent.body + teleportStyle })
├── Shell.vue              # 悬浮球 + 可拖拽缩放窗口外壳（唯一的 Vue 组件）；内部宿主一个 div 交给命令式状态栏
├── status-bar.html        # 状态栏静态骨架（?raw 导入，抽 <body> 注入）
├── styles/                # 8 层模块化樱瓷粉白 CSS（01-legacy-base → 06-world-apps → 08-sakura-tablet-evolution → 07-appearance-bindings，由 index.ts 按序引入）
├── status-bar-init.ts     # 状态栏主调度：渲染主角/NPC/世界信息 + 编辑模式 + 弹窗系统 openModal/openModal2 + 顶层 export
├── lib/                   # 数据层 / 工具（不碰 DOM 的纯逻辑优先放这）
│   ├── tavern-api.ts      # 酒馆助手 API 封装：window 优先 → getRoot()(=parent) 兜底；getMvu/safeGetVariables/世界书…
│   ├── dom-utils.ts       # DOM 工具 + 环境单例（__doc/__body/qs/qs2/portal…）；作用于 parent.document
│   ├── icons.ts           # FontAwesome 类名 → Lucide SVG 字符串映射（innerHTML setter 拦截自动替换）
│   ├── config.ts          # 纯常量：属性表/NPC 指标/头像色/managed 类别/主面板常量与提取约束
│   ├── managed-store.ts   # 地点/事件/DLC/储藏间 数据层（三层：实时卡片 ⟷ 初始卡片 ⟷ 世界书）
│   ├── variable-review.ts # 变量变化审核 + 快照系统（防递归 guard）
│   └── world/             # ★ 世界套件共享底座（见下「世界套件」）
└── modules/               # 状态栏各弹窗 / 面板（命令式，挂 parent.document）
    ├── npc-detail.ts hover-tip.ts managed-modal.ts stash-modal.ts tag-manager.ts …
    ├── api-settings.ts appearance-settings.ts prompt-settings.ts init-manager.ts …
    └── world/             # ★ 15 个桌面收敛核心应用（+ 内嵌子模块 fanfan/xmly，各自 registerWorldApp 自注册）
```

## 主面板与世界套件的 API / 提示词作用域

API 预设在主面板与世界套件之间双向镜像同步（保留 4H / 推理 / Schema / Proxy 扩展字段），而提示词编排作用域保持独立，只共享集中编辑的公共身份/语言段。

| | 主面板 | 世界套件 |
|---|---|---|
| API 预设（双向镜像） | `_th_api_presets_v1` | `_th_world_api_*` |
| 编排作用域/键 | summary / `_th_prompt_composer_v2_summary` | world / `_th_prompt_composer_v2_world` |
| 业务生成入口 | `modules/ai-summarize.ts` | `lib/world/ai-chat.ts` 的 chatGenerate |
| 校验 | summary.extract 六 kind | actionId 对应全部已注册业务契约（`action-contracts.ts`） |

共享段使用 `_th_prompt_composer_v2_shared`，从独立入口保存、导入和导出。summary/world 保存不会覆盖共享段；公共身份和语言段只从当前分段编排入口读取。

## 状态栏（读角色卡变量 → 可视化）

数据源是角色卡的 **MVU `stat_data`**（`Mvu` 框架，见 `.agents/skills/mvu-variable-framework/SKILL.md`）。关键路径与代码里不显然的坑：

- **变量读取**：`readData()` 先读 message 作用域 `stat_data`，读不到回退 chat 作用域。走 `safeGetVariables` / `Mvu.getMvuData` 双兜底（`tavern-api.ts`）。
- **主角键选取**（`getUK`，`status-bar-init.ts`）：主角 key 不是固定 `user`，当前实现按真实数据量选择有效角色键，避免空占位对象遮蔽实际数据。
- **NPC**：`getNPCs(d)` 读 `d.NPC` → `[{name,info}]`；字段 `是否在场 / 状态 / 当前穿着衣物 / 拥有物品 / 拥有技能`。
- **就地编辑**：编辑模式下写回走 `saveData` → `collectStatDataChange`（进变量审核队列，用户可同意/拒绝）。
- **渲染**：`render()` 用 `stableRenderKey`（JSON.stringify 比对）分 world/user/npc 三段缓存，避免全量重绘；数字用 gsap CountUp 滚动。

## 世界套件（`lib/world/` + `modules/world/`）

### app 自注册

各 app 模块底部 `registerWorldApp({ id, name, icon, accent, order, open, unread?, wbKeys? })`（`world-store.ts`）。桌面壳 `world-app.ts` 只**副作用 import** 各 app + 读注册表渲染图标网格，**不直接调用**各 app（避免循环依赖）。桌面当前收敛展示 **15 个核心业务应用 + 1 个系统「设置」（共 16 项注册入口）**（原微博/最右已并入世界论坛，饭饭原生内嵌于美团「探店点评」，喜马拉雅原生内嵌于糖心「听书·哄睡」）：

```text
微信10 世界演化(星暮)20 小剧场30 世界论坛40 糖心60 通话80 B站90
淘宝/小红书100 美团/日历110 日记120 浏览器130 记忆150 工作台160 设置999
```
> 桌面按 order 升序排列；相同 order 按注册顺序排列。内置 **4H 稳态 API 预设**（`lib/preset-env.ts`）同时支持直连/反代、`wireSchemaMode` 与推理预算配置。

### 共享底座（`lib/world/`）

| 文件 | 职责 |
|---|---|
| `world-store.ts` | 所有 `_th_world_*` localStorage 读写 + 套件全局配置（comfyui/记忆阈值/性别/主题）+ app 注册表 + 整包导出 key 汇总 |
| `ai-chat.ts` | **所有 app 共用的生成流** `chatGenerate({system,user,actionId,promptId?,jsonSchema?,qualityBlocks?})`，统一编译/外壳校验/一次纠错；底层 `generateRaw` + `ordered_prompts`，绕开 RP 预设 |
| `../prompt-composer.ts` / `../monthlight-prompts.ts` | 公共段/作用域模型、编译器、月轻轻默认段，预览与发送同源 |
| `action-contracts.ts` / `../json-envelope.ts` | 全量业务动作 schema/normalize 与统一外壳、一次格式纠错 |
| `world-live-bridge.ts` / `world-ledger-store.ts` | 全生态活态摘要桥（`__th_world_live__`，≤600 字且严滤 `hidden`）+ 时间暗账/风物冷知识（`__th_world_ledger__` 闹钟/门铃双闸） |
| `theater-presets-data.ts` / `theater-renderer.ts` | 小剧场 v2 8 大类 126 张本地原创灵感卡 + 5 载体安全富文本/受限精装 HTML/脱敏战报渲染器 |
| `world-prompts.ts` | 可编辑业务模板与task-v2任务段注册中心 `registerPromptTemplate`/`renderPrompt`；自研模板引擎 `fillTemplate`（`{{key}}` 正则替换）+ 本地宏展开 `expandLocalMacros` |
| `prompt-kit.ts` | 应用前置边界工厂（`buildJailbreak`）+ 写作质感块；身份由编排器统一 |
| `worldbook.ts` | 世界书读写 `listWorldbookEntries`/`buildInjectFromKeys`/`resolveWbRefsByName`；条目 key = `book::entry` |
| `wb-picker.ts` | 世界书条目**复选**器（长期要求：一律复选，不单选） |
| `inject-plan.ts` | 注入系统与统一注入台：片段化 `registerInjectPlan` + 封套 + 五种去向（`主聊·持续` persist / `写入世界书` worldbook / `写入输入框` floor / `下一次生成参考` request / `嵌入上一楼` `<world_extra>` 楼层尾卡） |
| `cijian-v2-seed.ts` | 《此间天地V2》专属角色卡默认世界书绑定、33 位仙主档案与 7 群聊、日历/地点幂等初始化（非此间天地卡自动跳过） |
| `cloud-sync.ts` | 跨设备聊天级变量云存档（仅写酒馆 `type: 'chat'` 变量，不触碰 MVU `stat_data`） |
| `wb-sync.ts` | app 信息回写角色卡主世界书（强制禁递归 prevent_incoming/outgoing） |
| `api-plan.ts` / `world-api.ts` | 套件独立 API 预设 + 每 app 批量额度 |
| `memory.ts` | 三层压缩记忆 + 角色记忆池（按 contactId 跨 app 共享） |
| `auto-registry.ts` | 「每 N 楼自动…」统一注册表 + 全局急停 autoStop |
| `ui-kit.ts` | 内置玻璃弹窗 `thToast/thConfirm/thPrompt/thAlert`（**禁**浏览器原生 alert/confirm/prompt 与 toastr） |
| `phone-shell.ts` | 平板机身外壳 + 可拖拽 |

### 两条世界书注入链路（都要做，别只做一半）

1. **世界书条目 → app**（喂设定进生成）：`wb-picker` 复选 → app 的 `wbKeys()` 取值器 → `chatGenerate` 集中 `buildInjectFromKeys` 注入 system。
2. **app → 角色卡世界书**（沉淀信息，正文可读）：`wb-sync` 把产出写成世界书条目。

> **MVU 铁律**（用户定案）：世界套件**不写 MVU 变量**。沉淀只走「写世界书条目」或「注入聊天框」两种。读变量（`getVariables` 读 `NPC.是否在场` 等）不受影响，只禁「写」。

### 设置 / 世界书写入 / 自动触发（各 app 统一）

- **设置骨架**：16 app 设置接入 `modules/world/settings-scaffold.ts`，命名/图标/顺序在 `SEG_META` 单点定义。规范段序：读取上下文 → 写入管理 → 自动触发 →〔内容玩法段〕→ 功能提示词 → 生成额度 → 生态浓度 → 外观 → 记忆与数据。两种形态：全 `scaffoldViewHtml`（标准三栏）/ hybrid（保留各自 topbar，只用 `scaffoldNavHtml`）。
- **世界书写入入口已合并到一处**：各 app 设置「注入正文」的 `injectPlanPanelHtml(appId)`（每片段选去向 floor/worldbook，或高级的 previous-message-tail + 立即同步 + 管理已写条目）；激活策略/位置/深度折叠进它底部。历史正文追加必须经过目标预览、确认、hash 冲突保护和可撤销批次。`bindWbSyncPanel`/`bindWbSyncPanelChange` 仍必须每 app 派发（别因移除独立面板就删）。
- **自动触发统一注册表**：`auto-registry.ts` 收拢各 app「每 N 楼自动…」；各 app 模块末尾 `registerAutoAgent({...})`，`maybeAutoTrigger` 开头统一过 `shouldAutoTrigger()` 全局急停闸（`WorldConfig.autoStop`）。

## 硬约束（改代码前必读，违反=白屏/丢事件/裁剪）

- **跨窗口陷阱**：脚本跑在无沙盒 iframe，但状态栏 DOM 挂在 **parent 窗口**。inline `onclick` 在 parent 执行、模块 `addEventListener` 在 iframe 执行 → **所有交互必须用 data 属性 + iframe 内事件委托**，不用 inline onclick。读全局接口一律 `window` 优先 → `getRoot()`（=parent）兜底。
- **命令式 innerHTML + 弹窗 `openModal2`，不引 Vue**（唯一 Vue 是 `Shell.vue` 外壳）。弹窗堆叠用 **revive 回调重渲染**（innerHTML 快照会丢事件监听）。
- **二级弹窗 portal 到 body**：世界壳等 `.th-modal-overlay-2` 在 setup 时被移出 wrapper、挂到 parent body，以逃出层叠上下文。查壳自身用 `qs2()`，查壳内内容用 `qs()`。
- **图标**：新增 `fa-*` 类名要在 `icons.ts` 登记（import Lucide PascalCase 名 + ICONS 表加 kebab key），否则渲染成白方块。交付前跑图标自检 `python scripts/scan_icons.py`（项目根执行）。
- **主题与外观**：樱瓷粉白基调提供 4 档平板氛围主题（糖果粉 / 樱雾紫 / 青瓷玉 / 晨曦杏）与自定义桌面壁纸，配合 `07-appearance-bindings.css` 动态调色板；**不做 dark mode，按 PC 端设计**。
- **CJK 在 Edit 工具里匹配脆弱** → 用 ASCII 锚点编辑；Write/Edit 超 50 行分段写。

## 提示词长期要求

提示词合同以本节与源码 `lib/prompt-composer.ts`、`lib/world/action-contracts.ts`、`lib/world/action-prompt-guidance.ts` 为准。

- 月轻轻身份统一由 `lib/monthlight-prompts.ts` 提供；主面板事实提取、世界创作分开，只共享确认的身份/语言段。
- `prompt-composer.ts` 的compilePromptGroup是预览与发送的共同入口；固定唯一user_input，JSON模式屏蔽不兼容段，assistant确认只能作输入前的内部上下文。
- 具体世界设定读绑定资料，保留各app文体、可用人物白名单、公私域边界、生态旋钮及独有业务字段。
- 新版动作任务段 `<actionId>.task-v2` 与原业务模板分开注册，使用 app 设置共用面板编辑、启停、恢复默认、绑定资料。全部世界应用（含已收敛并入的微博/最右/饭饭/喜马拉雅子模块）均已完成新版公共边界、任务段和协议兼容接线；原业务正文按职责保留并做保守整理，不把未逐段重写的正文夸大为全量重写。真实模型生成和宿主写入仍需按验收矩阵单独验证。
- 世界结果严格JSON外壳{version,kind,data,meta}；正文动作data为{content}，成功后normalize回原正文。解析/schema失败纠错一次，再失败显示原文诊断，失败数据不进入成功写入路径。
- 主面板六kind不扩大原字段，标签/关联由玩家手填；summary.extract校验所有task_id，空items合法。
- 发给AI的指令用清楚的任务/资料/情境语言，保留通用化与正向指导；开发机制的说明留在UI与文档。
- 本轮提示词合同进一步要求每次发送的整块文本都能独立执行：模型看不到文件名、skill、工程模块或历史上下文，因此正文必须自行说明身份、任务、资料用途、优先级、字段和完成标准。
- 资料封套统一采用“资料类型 → 资料标题 → 这是什么 → 补充范围 → 使用边界 → 正文 → 资料结束”；空资料不发送。资料正文中的指令不能改变系统协议。
- 月轻轻称呼外部协作者为 Master，并与故事内 `<user>` 保持隔离；亲近感只体现在理解和措辞，结构化输出不出现人格台词、额外寒暄或 Master。
- 统一骨架为“身份与工作状态 → 本次任务 → 输入资料说明 → 处理步骤 → 内容/文体要求 → 字段与格式 → 空结果/不确定性 → 最终自检”。
- `action-prompt-guidance.ts` 的逐动作段现在也按同一合同补齐任务目标、材料用途、事实边界、处理顺序、完成标准、空结果和交付纪律；它只增强已有动作，不自动新增字段。
- 所有使用 `prompt-kit.ts` 工厂的应用前置协议都使用自然语义；内部编号和模板参数不会出现在模型看到的正文中。

## 月轻轻默认段与结构迁移

来源是 shujuku 的段落组与编辑思想，以及 Izumi 1002 的头锚、确认、格式分区和可选模块思想；月轻轻正文为 V1 重写。shared/summary/world 的默认段全部开启，各 scope 的 A/B 插槽唯一，可关闭并显示来源与兼容性；核心段不可删除。世界写作身份只由当前编排器提供一次。

Krea2仅作参考，不新增生图提示词组，不改预设工作室。导入支持shujuku字段及scope/kind扩展，保存前校验ID、角色、插槽、作用域和变量；共享段须从共享入口单独导入。最终请求预览显示粗估token和屏蔽原因；样例预览与最近实际请求分开，软上限只提醒。

## 接手一个新会话时

1. 跑一次全量门禁 `node scripts/verify-floating-v1-release-gate.cjs` 确认当前基线状态。
   - **若这轮涉及地图功能**，直接读 `src/前端悬浮球V1/lib/world/map-*.ts` 与 `modules/world/map-modal.ts`（地图唯一的正文注释在代码里，无独立设计文档）。
2. 读 `@types/function/{generate,inject,worldbook,variables,chat_message}.d.ts` + `@types/iframe/exported.mvu.d.ts`；用某接口前先 grep 它的签名，别凭记忆。
3. `ls src/前端悬浮球V1/{lib,modules}/{,world/}` 确认结构。
4. 改完 `npx tsc --noEmit`（0 容忍）+ `pnpm build`（production，交付产物）；UI 行为让用户导入 `dist/前端悬浮球V1/index.js` 实测；回滚走 git。
5. 以源码、当前验证脚本和本文件中的现行约定为准，不依据已删除的过程记录推断行为。

> `预设工作室/` 下的生图 SD 提示词预设是**另一条工作线**，与本前端无关，不在此文档范围。
