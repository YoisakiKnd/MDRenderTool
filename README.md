# MDRenderTool

一款 **纯前端、本地渲染、支持超大文件** 的网页版双栏实时 Markdown 编辑器与多图表渲染工作台。

使用 Svelte 5 和 CodeMirror 6。Markdown 解析运行在 Web Worker 中，Mermaid 和 PlantUML 官方浏览器引擎随站点打包，按语言加载。首屏核心 JS 约 **180 KB (gzip)**。草稿和图表缓存在浏览器本地。

---

## 核心特性

- **双栏实时编辑与大文件虚拟化**
  - CodeMirror 6（B-tree 文本模型 + 原生视口虚拟化）搭配基于 **Fenwick Tree（树状数组）** 的预览区虚拟滚动，支持数万行级文档流畅滚动与 `O(log N)` 双向精确同步滚动。
  - Markdown 解析、块级内容哈希 Diff、代码词法高亮、LaTeX 公式和轻量图表引擎都运行在 Web Worker 中。
- **Mermaid 与 PlantUML 原生语法**
  - 使用 `mermaid` 或 `plantuml` 代码围栏。支持时序图、流程图 / 活动图、类图、状态图、ER 图、思维导图、甘特图和饼图。具体语法由锁定版本的浏览器引擎决定。
  - 两个引擎各自在沙箱 iframe 中测量和绘制。原有 8 个轻量引擎保留，用于简写、项目扩展和官方资源不可用时的回退。
  - 遇到未收录的冷门图表语法时优雅降级提示并展示原始源码；已渲染图表支持全屏滚轮缩放/拖拽查看、复制 SVG 及单图高清 PNG 导出。
- **完整技术文档排版能力**
  - 支持 GFM 表格与任务列表、**LaTeX 数学公式**（KaTeX 按需懒加载，仅自托管 `woff2` 字体）、自研 15+ 语言超轻代码词法高亮、**脚注**（正文悬浮气泡预览 + 文末脚注区）与可折叠联动 **TOC 大纲**。
- **四大懒加载导出系统**
  - **HTML**：零外链单文件自包含 HTML（可选折叠目录）。
  - **PDF**：原生矢量打印管线 + 精细 `@media print` 分页与防截断样式（文字可复制、无失真、不爆内存）。
  - **PNG**：单图 2×/3× 高清导出；整篇长文自动按安全 Canvas 高度分页并懒加载 `fflate` 打包 ZIP，防白屏崩溃。
  - **DOCX**：点击时按需懒加载 `docx`，映射原生 Word 标题、列表、表格、代码块、脚注与高清图表/公式图片。
- **三层本地缓存（二次打开免重下包）**
  - **Immutable Hash 分包** + **自托管极简 Service Worker**（App Shell 离线可用，懒加载 chunk 永久 Cache-First 复用）+ **IndexedDB**（自动保存本地多草稿、界面偏好与有界 LRU 图表渲染缓存）。
- **macOS 原生桌面风格界面**
  - 纯白一体阅读画布 + 浅灰侧栏 + 亮/暗双主题自动适配 + 极简 / GitHub / 书刊三套排版风格 + 专注模式 + File System Access API 本地文件读写。

---

## 安全设计

- **零外部第三方请求**：全站无外部 CDN、无 Google Fonts、无外链图床，可通过严格 CSP（`default-src 'self'`）校验。
- **防 XSS 与注入**：关闭 Markdown 原始 HTML 渲染，严格校验链接协议白名单，屏蔽外链图片与 SVG 图片，KaTeX 锁定 `trust: false` 与宏展开上限，所有 SVG 文本节点与属性严格 XML 转义并过滤非法控制字符。
- **防 DoS 保护**：单块图表限制最大行数与字符数、大代码块自动跳过高亮，官方引擎按语言串行绘制。

---

## 直接使用图表源码

在 Markdown 中粘贴完整代码块。PlantUML 也可用 `puml` 或 `uml` 围栏。图中显示的标题用 `title` 指定。

```plantuml
@startuml
title 校审与复核
skinparam backgroundColor #F7F9FC
skinparam sequenceMessageAlign center
skinparam participant {
  BackgroundColor #E8F0FB
  BorderColor #B9CDE8
  FontColor #22304A
}
participant "服务层" as SVC
participant "智能层" as AI #E6F6F3
SVC -[#14A896]-> AI : 复核
@enduml
```

项目也兼容 `SVC --> AI #14A896 : 复核`。在其他 PlantUML 工具中使用时，建议采用上面的箭头内配色。原有的 `@startpie` 使用轻量引擎。

首次使用一种语言时，浏览器从本站加载该引擎（gzip 约为 Mermaid 0.98 MB、PlantUML 2.30 MB）。生产部署在 HTTPS 或 localhost 上，首次成功加载并缓存后可断网绘制新图。浏览器清除缓存或更新引擎后需要重新加载。远程图片、外部包含和交互脚本不可用。详见 [图表引擎说明](docs/DIAGRAM_ENGINE.md)。

## 快速开始

需要 **Node.js 22.18+** 与 **pnpm**。

```bash
# 安装依赖
pnpm install --frozen-lockfile

# 启动本地开发服务器
pnpm dev
```

首次打开会自动加载内置欢迎示例文档（涵盖 GFM、LaTeX、脚注与全部 8 种自研图表）。支持直接拖拽 `.md` / `.markdown` / `.txt` 文件至编辑器打开。

### 常用命令

```bash
pnpm test                # 运行全部 Vitest 单元测试
pnpm run check           # svelte-check + TypeScript 严格类型检查
pnpm run build           # 生产构建（含 chunk 拆包与 SW 清单注入）
pnpm run test:native     # 构建后用 Chromium 检查实际渲染、PNG 下载、离线重绘
pnpm run audit:build     # 审计算法/依赖产物体积与分包清单
pnpm run preview         # 本地预览生产构建与离线 Service Worker
pnpm run stress 50000 /tmp/mdrt-stress.md 80   # 生成 5 万行 + 80 张图的压测文档
```

---

浏览器测试使用 Playwright Core。如本机尚无对应版本的 Chromium，先执行 `pnpm exec playwright-core install chromium --only-shell`。

## 快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl / Cmd + O` | 打开本地 Markdown 文件 |
| `Ctrl / Cmd + S` | 保存 Markdown 文件 |
| `Ctrl / Cmd + E` | 打开导出面板 |
| `Ctrl / Cmd + \` | 展开 / 收起左侧大纲与草稿栏 |
| `Ctrl / Cmd + Shift + P` | 循环切换 仅编辑 / 双栏 / 仅预览 |
| `Ctrl / Cmd + F` | 编辑器内查找与替换 |
| `Ctrl / Cmd + B / I / K / \`` | 加粗 / 斜体 / 链接 / 行内代码 |
| `Esc` | 退出专注模式或关闭弹窗 |

---

## 静态部署

执行 `pnpm run build` 后，将 `dist/` 目录部署到 HTTPS 静态托管服务。

- **Nginx** 使用构建自动生成的 `build/generated/nginx.conf`，按需修改站点根目录。
- **Cloudflare Pages / Netlify** 直接发布 `dist/`，其中已包含生成的 `_headers`。

引擎脚本通过 CSP 哈希授权。每次构建请同步更新部署配置，避免用 `deploy/` 中的模板覆盖生成文件。自定义 CSP 须保留生成的两个脚本哈希以及 Graphviz 使用的 `wasm-unsafe-eval`。

---

## 架构文档

完整的架构设计、渲染管线、8 大图表引擎 IR 规范与任务清单见 [`docs/`](docs/) 目录：

- [docs/SPEC.md](docs/SPEC.md) — 总规范、性能预算与三层缓存体系
- [docs/RENDER_PIPELINE.md](docs/RENDER_PIPELINE.md) — Worker 通信协议、虚拟滚动与同步滚动
- [docs/DIAGRAM_ENGINE.md](docs/DIAGRAM_ENGINE.md) — 统一 IR、Sugiyama / Tree 布局算法与 8 种图表规范
- [docs/UI_AND_EXPORT.md](docs/UI_AND_EXPORT.md) — 界面交互与四大导出模块设计

---

## License

[MIT](LICENSE)
