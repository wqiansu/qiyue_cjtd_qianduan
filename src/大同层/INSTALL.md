# 《此间天地》大同层 · 安装与热更新指南

## 方式一：1 行永久自动更新（推荐，基于 GitHub Pages + 多 CDN 降级）

1. 打开《此间天地》角色卡；
2. 进入 **酒馆助手 → 脚本库 → 当前角色卡 → 角色脚本**；
3. 新建脚本（名称随意，如「此间天地·大同层」），粘贴下面这一行并启用：

```js
import 'https://wqiansu.github.io/qiyue_cjtd_qianduan/loader.js';
```

> 说明：`loader.js` 会按顺序自动尝试 `testingcf.jsdelivr.net` → `fastly.jsdelivr.net` → `cdn.jsdelivr.net` → 同源 GitHub Pages，任一节点故障自动切备源；全部超时将自动恢复酒馆原生 `#chat` 与输入框，绝不卡死聊天。
> 首次启用 GitHub Pages：在 GitHub 仓库 **Settings → Pages → Build and deployment** 选择 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)` 保存即可。

---

## 方式二：直接锁定发布 Tag（无需 GitHub Pages）

若希望固定使用某一具体版本，可直接粘贴对应 tag 地址：

```js
import 'https://testingcf.jsdelivr.net/gh/wqiansu/qiyue_cjtd_qianduan@v2.0.0/release/datongceng/fullscreen.mjs';
```

海外或备用节点：

```js
import 'https://cdn.jsdelivr.net/gh/wqiansu/qiyue_cjtd_qianduan@v2.0.0/release/datongceng/fullscreen.mjs';
```

---

## 方式三：离线单文件本地使用

执行 `pnpm build` 后，单文件产物位于 `dist/大同层/index.js`，可直接配合本地静态服务或酒馆脚本加载，无需任何外部 chunk 请求。

---

## 发版与一键回滚流程（作者维护）

1. 完成改动后执行全量构建与门禁：
   ```powershell
   pnpm exec tsc --noEmit
   pnpm build
   pnpm check:datongceng
   pnpm check:v1:release
   ```
2. 修改根目录 `loader.js` 中的 `VERSION`（例如 `v2.0.0`），提交并打新 tag 推送：
   ```powershell
   git tag v2.0.0
   git push origin main --tags
   ```
3. **紧急回滚**：只需将根目录 `loader.js` 的 `VERSION` 改回上一可用 tag（如 `v1.3.0`）并推送到 `main`，玩家刷新酒馆即可回退，无需修改导入代码。
