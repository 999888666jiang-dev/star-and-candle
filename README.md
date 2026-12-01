# 星烛 Star & Candle

> 把问题交给星，把答案留给自己。

星烛是一间给成年人自我对话的阅览室：写下你的问题，抽一张（或三张、五张）塔罗，读一份结构清楚、不吓人的解读，并把它留在本机。

它不是算命承诺站，不预测命运、不替你做决定。牌只提供一个重新看见处境的角度，最后的判断仍然属于你。

## 运行

纯静态站点，不需要安装、构建或任何依赖：

```powershell
python -m http.server 8000
```

然后在浏览器打开 <http://127.0.0.1:8000/>。

也可以把整个目录放到任意静态托管（GitHub Pages、对象存储、Nginx 等）。除可选的 AI 解析外，站点不会发起任何外部请求。

## 路由

使用 hash 路由，刷新和直接打开都能恢复：

`#/` 首页 · `#/ask` 定题 · `#/spread` 选阵 · `#/ritual` 仪式 · `#/reveal` 揭示 · `#/reading` 解读 · `#/journal` 我的记录 · `#/cards` 牌库 · `#/method` 方法与边界 · `#/privacy` 隐私

完整流程：首页写问题 → 定题 → 选牌阵 → 洗牌 / 切牌 / 抽牌 → 三拍揭示 → 解读 → 保存 / 再抽一次 / 删除，记录保存在本机。

## 技术栈

- 原生 HTML + CSS + JavaScript，无框架、无构建步骤、无 npm 依赖、无 CDN、无第三方运行时。
- 单页应用 + hash 路由；所有资源本地自托管。
- 设计变量集中在 `assets/styles/tokens.css`；页面样式只用变量，不写裸色值。
- 牌库与解读数据：`assets/data/cards.js`（78 张牌义）、`assets/data/spreads.js`（牌阵与位置）、`assets/cards/manifest.json`（牌图清单）。
- 规则解读引擎：`assets/js/engine.js`，无网络也能生成完整六段解读。
- 可选模型解析：`assets/js/ai.js`，只在你主动点击后由浏览器直接请求 DeepSeek。
- 字体：`assets/fonts/` 内的 Fraunces / Inter（本地 woff2，`font-display: swap`），不向第三方字体服务发请求。

## 解读是怎么生成的

这份解读默认由站内按牌义规则生成；如果你选择接入模型，解读将由 AI 生成。它只是提供一个新视角，不是真人占卜，也不替你做出决定。

- 默认解读：站内 78 张牌的原创改写牌义 + 牌阵位置 + 话题模板组合生成，不编造牌义；逆位只描述为受阻、向内、延迟或需要调整。
- 可选 AI 解析：在解读页输入你自己的 DeepSeek API 密钥后，点击「开始解析」才会把你的问题、话题、牌阵与牌面信息发送给 DeepSeek（`api.deepseek.com`），让模型在规则解读之外再做一次补充解析。请求由浏览器直连，不经过本站服务器。
- 密钥只保存在当前标签页的 `sessionStorage`，关闭标签页即清除；不写入记录、不写进网址、不做日志。
- 模型返回的内容会在前端做结构、长度与用词校验；失败时保留规则解读，只给一句人话提示。

## 隐私

- 问题草稿与解读记录只保存在你这台设备的 `localStorage` 里，最多 50 条，可随时在「我的记录」或「隐私」页删除。
- 没有后端服务器，问题原文不会上传到本站。
- 不接入第三方行为分析脚本，不做跨站追踪，不做社交分享。
- AI 解析是唯一的对外请求，且必须由你主动点击触发。

## 素材与许可

- **牌面**：1909 年出版的 Rider-Waite-Smith 塔罗，Pamela Colman Smith 绘制、A. E. Waite 指导，William Rider & Son 出版。作品已进入公有领域（public domain）。牌图经 Wikimedia Commons 文件页核对，本地文件经由开源仓库 krates98/tarotcardapi 获取。「Rider-Waite」与「Rider-Waite-Smith」是 U.S. Games Systems, Inc. 的注册商标，本站不以该名称作为产品名。
- **牌背**：本站自绘的星盘 SVG，原始文件与静态兜底 PNG 一并包含在 `assets/card-back.svg`、`assets/card-back.png`。
- **牌义与数据**：站内牌义为原创改写，事实基础来自 1910 年 A. E. Waite《The Pictorial Key to the Tarot》的公版原文与传统韦特牌义；数据结构整理时参考了 ekelen/tarot-api、MarketingPipeline/Tarot.js（MIT）、LindseyB/tarot-api（MIT）、omararafah50/tarotui（MIT）与 krates98/tarotcardapi 等公开项目。
- **字体**：Fraunces 与 Inter，SIL Open Font License 1.1；许可全文见 `assets/fonts/OFL-Fraunces.txt`、`assets/fonts/OFL-Inter.txt`。
- **全息卡牌交互**：原生 WebGL2/CSS 移植参考 React Bits 的 HoloCard（https://reactbits.dev/components/holo-card），版权归 David Haz，MIT + Commons Clause；许可全文见 `assets/THIRD_PARTY_NOTICES.md`。本站未引入 React 运行时，也未单独售卖或再分发该组件。

## 浏览器与可访问性

- 移动优先，适配 390 / 768 / 1440 三档视口；无 body 横向滚动。
- 键盘可完成定题、选阵、抽牌、揭示、保存与删除；抽牌结果通过 `aria-live` 播报。
- 支持 `prefers-reduced-motion`：揭示改为 200ms 淡入，仪式节奏缩短，不播放长动画。
- 无音效、无粒子、无回弹、无常驻动画；夜面（仪式 / 揭示）与纸面（其余页面）共用同一套字号、间距与圆角。

## 本地存储的键

| 键 | 位置 | 用途 |
|---|---|---|
| `star-candle.draft.v1` | localStorage | 问题草稿与话题、牌阵选择 |
| `star-candle.readings.v1` | localStorage | 保存的解读记录（最多 50 条） |
| `star-candle.current.v1` | sessionStorage | 当前这一次解读 |
| `star-candle.ceremony.v1` | sessionStorage | 当前这一次抽牌结果 |
| `ds_key` | sessionStorage | 可选的 DeepSeek 密钥，仅当前标签页 |

## 已知限制

- 仅提供中文界面。
- 牌图源扫描件比例与原牌存在细微差异，页面容器固定 1:1.72 并使用 `object-fit: contain`，不裁切也不拉伸。
- 不包含账号系统；所有记录都属于当前浏览器。
- AI 解析依赖第三方服务与你的密钥；服务不可用时只影响可选的补充解析，规则解读不受影响。
