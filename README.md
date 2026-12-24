# Prompt Translator（桌面 + 手机通用版）

一套共享核心转换引擎（`core.js`），同时支持 **桌面端 Chrome 扩展（Manifest V3）**、**手机端单文件离线网页应用（`index.html`）** 与 **Android WebView 嵌入**。将普通大白话需求在本地一键转换为结构化、可直接执行的 AI 提示词，减少反复补充与澄清。

## 架构与文件清单

```text
prompt-translator/
├── core.js         # 共享转换引擎（零 DOM 依赖，支持扩展、网页、Node、Android WebView）
├── manifest.json   # 桌面端 Manifest V3 配置（依次加载 core.js 与 content.js）
├── content.js      # 桌面端内容脚本（在 ChatGPT / Gemini 输入框旁注入“转换/撤销”）
├── popup.html      # 扩展弹窗设置页面（中文标签、无内联脚本）
├── popup.js        # 弹窗设置读写与 chrome.storage.local 同步
├── styles.css      # 弹窗与注入工具栏样式（严格命名空间隔离）
├── index.html      # 手机端单文件离线 PWA（内联 CSS、JS、核心引擎、图标与清单）
└── README.md       # 安装与使用说明（桌面 + 手机）
```

## 核心特性

- **单一引擎（`core.js`）**：零 DOM / 浏览器专属 API 依赖，桌面扩展与手机网页输出 100% 一致；也可直接通过 `globalThis.PromptTranslatorCore` 在 Android WebView 中调用。
- **100% 本地离线**：纯规则与关键词加权识别，无 API Key、无 CDN、无网络请求、无无障碍权限、无需 Root。
- **6 类任务识别**：`编程`（含语言、环境、输入/输出、边界条件）、`图像生成`（含主体、风格、构图、光影、画幅比例、反向提示词）、`数据分析`、`翻译`、`写作`、`通用`。
- **5 个标准区块**：目标（Goal）、背景（Context）、约束（Constraints）、输出格式（Output Format）、验收标准（Acceptance Criteria），缺失项自动填充默认值并标记 `[inferred]`。
- **多语言与详细度**：输出语言支持 `中文` / `英文` / `双语`；详细程度支持 `简洁` / `标准` / `详细`。

---

## 桌面端安装步骤（Chrome 扩展 · MV3）

1. 解压或保存 `prompt-translator` 文件夹到本地固定位置。
2. 打开 Chrome 浏览器，访问 `chrome://extensions`。
3. 开启右上角 **开发者模式**（Developer mode）。
4. 点击左上角 **加载已解压的扩展程序**（Load unpacked），选择 `prompt-translator` 文件夹。
5. （可选）将 **Prompt Translator** 固定到工具栏，点击图标即可开关按钮、切换输出语言与详细程度。
6. 打开或刷新 `https://chatgpt.com` 或 `https://gemini.google.com`，在输入框中输入需求后点击 **转换**，需要还原时点击 **撤销**。

---

## 手机端使用步骤（独立单文件离线网页 / PWA）

由于手机版 Chrome 不支持安装扩展、第三方 AI App 也无法注入内容脚本，手机端采用 **“输入 → 转换 → 一键复制 → 粘贴到任意 AI App”** 的安全流程：

1. 将单独的 `index.html` 发送到手机（或部署到个人静态 HTTPS 页面，例如 GitHub Pages / Cloudflare Pages）。
2. 用手机浏览器（Safari / Chrome / Edge）打开 `index.html`：
   - **直接离线使用**：文件已内联全部 CSS、JS、共享引擎与 SVG 图标，加载后断网可用。
   - **添加到主屏幕**：
     - **iOS Safari**：点击底部分享按钮 → **添加到主屏幕**。
     - **Android Chrome / Edge**：点击右上角菜单 `⋮` → **添加到主屏幕 / 安装应用**。
3. 使用流程：
   1. 在大输入框中写下普通需求（支持语音输入）。
   2. 保持 **自动识别**，或手动指定任务类型；按需切换输出语言与详细程度。
   3. 点击 **转换提示词**（不满意可点击 **撤销**，也可直接在结果框内微调）。
   4. 点击 **一键复制**，切换到 **ChatGPT、Gemini、Claude、豆包、DeepSeek** 等任意 App 粘贴发送。

> **关于内联 Service Worker 的说明**：`index.html` 已内联 Web App Manifest（`data:` URI）与 Service Worker 源码（在 `http:`/`https:` 协议下安全尝试 Blob 注册）。由于现代浏览器安全策略禁止 `blob:`/`data:` URL 注册持久 Service Worker，`file://` 本地打开时依靠全内联资源实现完全离线；若你部署到自己的 HTTPS 站点并需要完整的 SW 缓存更新，可将 `index.html` 中的 `SW_SOURCE` 单独保存为同目录 `sw.js` 注册。

---

## Android WebView 集成示例

`core.js` 无 DOM 依赖，可直接放入 Android `assets/` 并在 WebView 中调用：

```js
// 加载 core.js 后直接调用
const result = PromptTranslatorCore.convertPrompt('用 Python 写个快排', {
  language: 'zh',
  detailLevel: 'standard',
  requestType: 'auto'
});
// result.text -> 完整结构化提示词
// result.type -> 'coding'
```

---

## 隐私与安全说明

- 桌面扩展仅在 `https://chatgpt.com/*` 与 `https://gemini.google.com/*` 运行，仅申请 `storage` 权限。
- 手机网页版偏好设置仅保存在本机 `localStorage`，不上传任何输入内容。
- 桌面端内容脚本写入编辑器时不使用 `innerHTML`，兼容 Gemini 的 Trusted Types 安全策略。
