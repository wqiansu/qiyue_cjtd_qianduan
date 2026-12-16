# 大同层（《此间天地》伪 0 层沉浸式同层大前端）全流程计划

> **定位**：唯一进度真相源（Single Source of Truth）。每次会话启动/上下文压缩后先读本文件再续接；每完成一个里程碑立即勾选并更新底部「当前进度与交接摘要」。

---

## 一、目录边界与硬红线

- **工作目录**：`src/大同层/`（默认构建产物：`dist/大同层/index.js`；阶段 3 增补纯英文外链目录 `release/datongceng/` 与仓库根 `loader.js`）。
- **绝对禁止修改**：
  - `src/前端悬浮球V1/`（完整保留，仅允许通过 ES import 只读复用其成熟数据层与业务模块）
  - `src/此间天地前端状态栏/`、`预设工作室/`
  - `C:\AIjiuguan\SillyTavern\data\default-user\chats\` 与 `worlds\`
- **样式与命名隔离**：新壳及新组件全部使用 `.dtc-*` 类名与 `--dtc-*` 令牌，严禁引入 Tailwind 到宿主非 iframe DOM（遵循 `tavern-helper-script`），严禁在承载旧世界 App 的容器上施加 `transform` / `filter` / `backdrop-filter`。
- **代码体积红线**：单 `.ts` / `.vue` 文件控制在 `<= 1200` 行内，按职责拆分，禁止再堆出 2000 行巨无霸文件；`tsc --noEmit` 必须 0 错误。

---

## 二、已锁定的产品与视觉设计契约

1. **入口封面 — 「爱心情书」**
   - 不使用自定义图片；以粉白釉瓷信封 + 玫瑰爱心蜡封视觉呈现，信封/信笺展示《此间天地》与当前存档日期、地点。
   - 点击信封触发**破蜡封 → 掀开信封盖 → 信笺抽出淡入**动效（尊重 `prefers-reduced-motion`），顺滑进入正式剧场。
   - 封面下方提供「下次自动直进剧场」偏好勾选，以及宿主页层级 44×44px「返回原生聊天」按钮。
2. **浏览器视口内铺满模式（绝不强占 OS F11）**
   - 默认**「酒馆主区铺满」**：保留顶部 `#top-settings-holder` 原生菜单栏；工作台 `z-index` 严格低于酒馆 `.drawer-content`，检测原生抽屉打开时自动让位不遮挡。
   - 顶栏提供一键**「纯网页视口铺满」**切换，以及宿主页常驻 44×44px**「返回原生聊天」**逃生钮（即使脚本异常也能恢复 `#chat`）。
3. **三区空间骨架（「左画右书 + 隐形工具细轨」）**
   - **左栏「人物画境」**：宽 ~28%，**默认展开**（可收起）；高清竖立绘直连本地图库（未授权时显示轻量化「一键恢复本地立绘」提示），底部渐变融出角色名与神态/衣着短签、在场小圆头像快切、核心好感/状态与可展开属性/衣物/背包；支持 AI 回复后自动聚焦当前活跃在场角色（手动锁人时不乱跳）。
   - **中栏「瓷笺剧场」**：居中黄金阅读列 `680px~740px`，**现代轻卡片流**（每楼极淡微浮瓷片区分角色与玩家，无厚重聊天气泡）；顶部一条极简「天时地候眉标」+ 轻脉动提示（变量待审/世界书自动切换撤销胶囊）+ 一键「纯书卷专注模式」；单楼悬停才显 Swipe / 编辑 / 重生成 / 删除轻操作条。
   - **最右 48px「隐形工具细轨」**：收口「世界平板（20 App）」「地图/名册」「世界书/NSFW」「注入台 V2」「变量审核」「本地图库」「外观设置」；点击从右侧滑出可调宽抽屉，不压黑遮罩，关掉即回纯粹沉浸。
   - **全局快捷**：`Ctrl+K` 模糊命令面板直达角色/地点/世界书/App；`< 960px` 窄屏自动退化为顶部精巧人物条 + 单栏正文 + 全宽滑出抽屉。
4. **底部输入框**
   - **保留酒馆原生 `#form_sheld` / `#send_form` 不搬动 DOM 节点**；通过 `ResizeObserver` 动态测量其高度并把工作台底边精准留白在正上方，100% 兼容原生扩展、QR 栏与附件功能。
5. **美术氛围基调**
   - 延续 **「粉白釉瓷 + 夜瓷暗调」**，叠加读取 MVU 时段与天气的 **「天时地候微光场」**（晨/昼/昏/夜柔和光晕 + 可选极轻气候微粒，弱动效模式自动停用）。

---

## 三、12 条强制工程护栏（施工自检表）

- [x] G1：`#chat` 仅通过专用属性 + CSS + `inert` 视觉隐藏，**绝不写 `is_hidden: true`**，绝不删改原节点与输入草稿。
- [x] G2：工作台未达到 `ready` 态绝不隐藏 `#chat`；启动失败/运行时异常自动解除隐藏并保留宿主页逃生钮。
- [x] G3：主区铺满层级低于酒馆 `.drawer-content`（预设/世界书/API/扩展抽屉永不被挡）。
- [x] G4：`#form_sheld` / `#send_form` 原位保留，`ResizeObserver` 同步底栏留白。
- [x] G5：剧情正文统一保留酒馆原生正则渲染与交互 iframe（如 Aqua 抉择），禁裸 `v-html` 注入未清洗 AI 文本。
- [x] G6：流式生成与长聊天直接沿用原生 `#chat` 增量更新，零卡顿重绘。
- [x] G7：监听完整 `MESSAGE_*` / `CHAT_CHANGED` / `VARIABLE_UPDATE_ENDED` 事件，防切档串台。
- [x] G8：进入全屏剧场时静默旧底部楼层挂载；切回「返回原生聊天」立即恢复完整原貌。
- [x] G9：承载 20 个旧世界 App 的容器严禁 `transform` / `filter` / `backdrop-filter`。
- [x] G10：注入台 V2 100% 兼容既有 `inject-plan.ts` 存储键与数据，零丢老数据。
- [x] G11：注入台 V2「仅本轮生效」轨道仅在真实 `MESSAGE_RECEIVED` 确认回复落库后自动卸载；API 失败或中途停止时保留供重试。
- [x] G12：阶段 3 外链分包使用纯英文路径 + `publicPath: 'auto'` + 锁 tag 版本 + 主/备 CDN 自动降级，并保留离线单文件构建双轨。

---

## 四、三阶段全流程路线

### 阶段 1：注入台 V2 独立组件重做（基础骨架 + 核心高频痛点先落地）
- [x] **1.1** 建立 `src/大同层/` 目录、设计令牌 `styles/dtc-tokens.css`（粉白釉瓷 + 夜瓷暗调 + 天时变量基础）与只读复用适配层 `lib/v1-bridge.ts`。
- [x] **1.2** 实现 `lib/inject-v2-store.ts`：封装旧 `inject-plan` / `ai-chat` / `message-tail-inject` / `wb-sync` / `input-draft-inject`，新增「仅本轮生效（One-shot）」生命周期队列与 `MESSAGE_RECEIVED` 安全自动卸载机制（G10, G11）。
- [x] **1.3** 实现 Vue 3 组件 `components/InjectWorkbench.vue`：
  - 左栏「素材来源池」：常用导演指令/手写卡 + 世界 App 动态素材（默认只展开非空 App，空 App 折叠）+ 快捷摘录 + IME 安全模糊搜索。
  - 右栏「生效三轨」：① 仅本轮生效 ② 持续生效（行内暂停/改文/调深度 `D0~D8`/删）③ 永久归档（写入世界书 / 嵌入指定楼层，带预览 diff 与撤销）。
  - 顶栏「Token 雷达 + 下一轮最终投喂预览」抽屉（按注入深度排序的真实文本 + 字符/估算 Token 占比条）。
- [x] **1.4** 建立 `src/大同层/index.ts` 最小宿主单例启动器（阶段 1 可独立验证，不破坏现有 V1 任何构建与门禁）。
- [x] **验收门**：`pnpm exec tsc --noEmit` 0 错误；`pnpm build` 同时产通 `dist/前端悬浮球V1/index.js`（6.29 MiB）与 `dist/大同层/index.js`（305 KiB）；`src/前端悬浮球V1/` 零改动。

### 阶段 2：伪 0 层全屏剧场大前端壳（爱心情书封面 + 左画右书 + 轻卡片流 + 完整收口）
- [x] **2.1** 实现 `lib/host-shell.ts`：宿主页封面期 `#chat` + `#form_sheld` `inert` 隐藏/恢复状态机、正式剧场期**原生 `#chat` 精装接管**（框入中栏 700px 黄金列并套用粉白/夜瓷现代轻卡片流样式，100% 保留 Aqua 预设 `✦ 抉择 ✦` 交互 iframe、流式打字、Swipe、编辑删除与原位 `#form_sheld`/QR 栏）、`#top-settings-holder` & `#form_sheld` `ResizeObserver` 几何同步、`.drawer-content` 自动让位、宿主页逃生钮「返回原生聊天」与「打开剧情界面」入口（G1–G8）。
- [x] **2.2** 实现 `components/LoveLetterCover.vue`：「爱心情书」粉白瓷封 + 玫瑰爱心蜡封破封掀盖动效 + 当前存档天时地点展示 + 「下次自动直进」偏好 + 减弱动效直切。
- [x] **2.3** 实现 `styles/dtc-theater-chat.css` + `lib/theater-state.ts`：MVU 实时快照读取（角色列表、在场状态、本地高清立绘、天时地候、变量待审计数）、最新发言活跃角色自动识别、精装轻卡片流（默认隐藏楼层杂钮，悬停浮现轻操作条；保留楼层内嵌 iframe 互动与流式流畅度）、`chatId + epoch` 防串台（G5–G7）。
- [x] **2.4** 实现 `components/PortraitRail.vue`（左栏默认展开人物画境：高清本地立绘、未授权轻恢复胶囊、在场快切、自动聚焦当前对话角色+钉住锁、核心好感状态与可展开衣物/属性/背包）与 `components/AtmosphereHeader.vue`（天时地候微光场 + 眉标 + 变量审核轻脉动 + 区域切换撤销轻胶囊 + 纯书卷模式切换）。
- [x] **2.5** 实现 `components/ToolRailDrawer.vue`（最右 48px 隐形工具细轨 + 可调宽右侧滑出悬浮抽屉，原生承载 `InjectWorkbench.vue`，零挤压中栏并一键拉起世界平板 20 App、地图名册、世界书控台、变量审核、本地图库、外观设置）+ `components/CommandPalette.vue`（`Ctrl+K` 全局模糊检索）+ `<960px` 窄屏自适应（G9）。
- [x] **2.6** 实机实时监听连调通过（`http://127.0.0.1:8000` 实测爱心情书封面、左画右书剧场、Aqua 抉择兼容、注入台 V2 双栏悬浮抽屉、返回/重进恢复均 0 报错）。

### 阶段 3：双轨外链分包与热更新（GitHub + jsDelivr + `loader.js`）
- [x] **3.1** 升级 `webpack.config.ts` 增加 `大同层` 外链分包构建目标（输出到纯英文 `release/datongceng/fullscreen.mjs` + `chunks/*.mjs`，`publicPath: 'auto'`，`chunkFormat: 'module'`，`chunkLoading: 'import'`，`InjectWorkbench` / `CharacterArchiveModal` / `PortraitGalleryStage` / `CommandPalette` 按需异步懒加载 + 异步 `<style>` 自动同步宿主页，同时保持离线单文件 `dist/大同层/index.js` 构建完好）（G12）。
- [x] **3.2** 编写仓库根目录 `loader.js`（锁版本 `v1.0.0` + `testingcf.jsdelivr.net` / `fastly.jsdelivr.net` / `cdn.jsdelivr.net` / 同源 GitHub Pages 四级自动降级 + 12s 超时回退原生 `#chat`）、发布门禁 `scripts/verify-datongceng.cjs` 与安装说明 `src/大同层/INSTALL.md`。
- [x] **3.3** 清理临时文件、跑通全套门禁（`tsc --noEmit` + `pnpm build` + `pnpm check:datongceng` + `check_cdn_imports.mjs` + `pnpm check:v1:release` 62 项校验），精准提交并推送 `main` 与 `v1.0.0` tag。

---

## 五、当前进度与交接摘要

- **更新时间**：2026-12-16
- **当前阶段**：`v2.0.0` 全原生 Vue 3 独立工坊重做封版（彻底清除旧版 V1 弹窗壳与兼容残留）
- **已完成**：
  - [x] **12 大全新原生 Vue 3 暗金/暖瓷高定组件全部重做落位**（仅只读复用纯 TS 数据存储层以保证老存档 100% 互通，零旧版 V1 DOM 弹窗壳）：
    - `DtcAssetsStashModal.vue`（7 分类世界资产库与跨存档储物间，支持标签筛选、收藏锁定、写回世界书、一键下发角色 MVU、JSON 导进导出）；
    - `DtcSummarizeModal.vue`（AI 剧情总结与记忆提炼工坊，支持楼层采样预览、模板与文风选择、历史归档、直写世界书与一键挂载注入台 V2）；
    - `DtcActivationModal.vue` + `activation-bus.ts`（开卡即运行的原生世界书实时激活监控 + 全书深度检视与在线编辑）；
    - `DtcInitStudioModal.vue`（角色世界书/MVU/7 大初始卡池健康体检 + 全量配置 JSON 一键备份恢复）；
    - `DtcAiConfigModal.vue`（独立副 API 预设池管理与实时连通测速 + 内置/自定义提示词模板工坊）；
    - 连同既有 `DtcCastOverviewModal` / `CharacterArchiveModal` / `DtcReviewModal` / `DtcGalleryModal` / `DtcWorldbookModal` / `DtcMapRosterModal` / `DtcReadingSettingsModal` / `InjectWorkbench` / `CommandPalette`，全部支持 8 方向自由拖拽缩放与双境主题；
  - [x] **彻底清除历史兼容残留**：删除 `dtc-v1-suite-theme.css`、删除 `triggerV1Panel` 旧 DOM 模拟点击、将 `world-tablet-bootstrap.ts` 瘦身为纯粹的 20 应用「世界平板」按需独立容器。
  - [x] **零改动 V1 源码的全量视觉统合皮肤层**：
    - `styles/dtc-v1-suite-theme.css`：全量重映射 V1 基础一/二级弹窗、设置中心侧栏、世界资产库（地点/事件簿/DLC/标签/导出）、跨存档储物间、AI 剧情总结、激活监控、世界书检视器、初始化体检、副 API 设置、提示词中心、云海舆图弹窗与通用 Dialog/Toast 的暗金/暖瓷双境样式与表单对比度；
    - `styles/dtc-world-tablet-theme.css`：重塑世界平板机身、顶栏与速切浮层、星夜/暖瓷活态桌面（小组件 + Bento 宫格 + Dock）以及全部 20 个世界应用（微信、世界演化与 13 维全景/日报/明信片/暗账、论坛、糖心、喜马拉雅、通话、小剧场、美团、饭饭、淘宝、小红书、B站、日历、日记、浏览器、记忆中心、工作台、世界设置），全量清理暗金模式下的硬编码白底与深色暗字，严格遵守 G9；
    - 仅在 `html.dtc-theater-on` 下生效，返回原生聊天即刻还原 V1 原貌。
  - [x] **100% 覆盖旧版悬浮球 V1 全量 22 个核心模块**：
    - 在线编辑引擎 `mvu-editor.ts` + 群像角色总览 `DtcCastOverviewModal.vue` + 典藏档案编辑态（支持全量 28 项 MVU 字段在线增删改、一键切在场/离场、衣物穿着/破损循环切、上传/清除自定义头像、JSON 快照导出）；
    - 全 7 个暗金原生模态框接入 `modal-window.ts` + `DtcWindowHandles.vue`（标题栏拖动、8 方向缩放、最大化/双击复位）；
    - `DtcGalleryModal.vue` 补齐按角色缩略图画廊预览与自定义头像替换；`DtcWorldbookModal.vue` 补齐地点+历法事件簿自动置顶与行内条目正文/关键词编辑；
    - `world-tablet-bootstrap.ts` 升级为完整独立 V1 套件宿主（双层 modal1/modal2 + 8 方向缩放 + 零桩真桥），按需懒加载直通：世界平板 20 应用、世界资产库（地点/事件簿/DLC/标签/导出）、跨存档储物间、AI 剧情总结与记忆提炼、世界书实时激活监控、初始化体检与可视化编辑器、独立副 API 设置、提示词模板中心、世界书深度检视器；
    - 补齐 `< 960px` 窄屏人物神龛滑出抽屉适配。
  - [x] **100% 脱离旧版悬浮球 V1 独立运行（硬仗 A）**：
    - 全套暗金原生懒加载独立模态框：`DtcReviewModal.vue`（变量审核与快照回滚）、`DtcGalleryModal.vue`（本地角色图库直连与目录构建）、`DtcWorldbookModal.vue`（世界书绿灯防爆 / NSFW / 历法联动控台）、`DtcMapRosterModal.vue`（九域云海名册与星图舆览）；
    - 按需懒加载独立世界平板宿主 `world-tablet-bootstrap.ts`（独立提供 G9 合规 `.th-modal-overlay-2` 与 `StatusBarBridge`，关闭旧 V1 后仍可 100% 拉起完整 20 应用世界平板）；
    - `theater-state.ts` 独立模式下自主接管变量审核采集、本地图库启动、历法与地点世界书自动联动。
  - [x] **沉浸式阅读掌控与视觉统一（硬仗 B）**：
    - `DtcReadingSettingsModal.vue` + `reading-prefs.ts`（栏宽/字号/行距/字体/对白与独白高亮/低动效/主题实时预览调节）；
    - 顶栏一键「专注阅读模式」（收起左栏，`Alt+F`）、人物卡司「视角锁定/自动跟随」开关、右侧长对话「首楼 / 最新楼」快捷跳转；
    - 多维交互体系升级：3D 光锥立绘全息倾斜与滚轮切图、情绪共鸣外框光晕、心动心声滚轮切句与 4.5s 自动播放、角色头像与状态符文悬停速览浮卡、全页签悬停预鉴 + 点击定格；
    - `CommandPalette.vue`、`LoveLetterCover.vue`（暖瓷浅色信封双主题自适应 + 在场角色徽章）、`CharacterArchiveModal.vue`（完整展示隐藏扩展变量、罗马星阶与封号晶石）、`InjectWorkbench.vue` 全量视觉统一。
  - [x] **双轨生产构建与发布门禁全绿（硬仗 C）**：
    - 离线单文件 `dist/大同层/index.js` + 外链纯英文按需分包 `release/datongceng/fullscreen.mjs` + 异步 ESM chunks；
    - `loader.js` 更新至 `v1.1.0`，保留 `src/前端悬浮球V1/` 绝对零改动。
