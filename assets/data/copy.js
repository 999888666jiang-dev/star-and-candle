/* 星烛 · 固定文案与静态内容
 * 纪律：
 *  - 安全声明 / AI 披露 / 危机提示 / 隐私说明 / 仪式引导 / 揭示等待 / 空态 / 错误
 *    由前端固定注入，模型与用户输入都不得改写；
 *  - 屏幕上的「解读来源」说明收敛为单一常量 interpretationNote，页脚 / 首页 / 
 *    方法与边界 / 解读页共用，避免「AI 生成」与「规则引擎生成」互相打架；
 *  - 用户输入、牌义数据、模型输出一律用 textContent 渲染，不使用 HTML 字符串。
 */
(function () {
  "use strict";

  /* 全站统一的「解读来源」说明（页脚 / 首页信任模块 / 方法与边界 / 解读页共用同一常量） */
  var INTERPRETATION_NOTE =
    "这份解读默认由站内按牌义规则生成；如果你选择接入模型，解读将由 AI 生成。它只是提供一个新视角，不是真人占卜，也不替你做出决定。";

  window.STAR_COPY = {
    brand: {
      zh: "星烛",
      en: "Star & Candle",
      tagline: "把问题交给星，把答案留给自己。"
    },

    nav: {
      cards: "牌库",
      method: "方法与边界",
      journal: "我的记录",
      cta: "开始抽牌",
      openMenu: "打开菜单",
      closeMenu: "关闭菜单"
    },

    /* ===== 固定文案（逐字） ===== */
    safety:
      "仅供自我反思与娱乐，不构成医疗、法律、财务或心理建议。塔罗不能替代专业意见。",
    crisis:
      "听起来你现在很难受。塔罗帮不了这件事，但有人可以。如果你愿意，请联系身边可信赖的人，或当地的专业心理援助机构。你不需要一个人扛。",
    privacyLine: "你的问题只保存在这台设备上，可以随时删除。",
    ritualLine: "深呼吸三次，把问题留在心里。",
    revealWait: "先别急着解释。",

    /* 全站统一的「解读来源」说明（页脚 / 首页 / 方法与边界 / 解读页共用） */
    interpretationNote: INTERPRETATION_NOTE,

    empty: {
      journal: "还没有记录。第一次抽牌会留在这里。",
      cards: "没有找到这张牌。换个关键词试试。",
      reading: "这次解读不在这里了。"
    },

    errors: {
      network: "网络好像走了会儿神。再试一次？",
      generate: "这次没读出来。牌面还在，可以再试一次。",
      deleteConfirm: "删除后无法恢复。确定吗？"
    },

    /* ===== 首页 ===== */
    home: {
      eyebrow: "TAROT · 自我对话",
      title: "把问题交给星，把答案留给自己。",
      subtitle: "星烛不预测命运。它用一副牌，帮你把心里那件事看清楚一点。",
      inputLabel: "你想问什么？",
      inputPlaceholder: "例如：我该不该接这个 offer？",
      primaryCta: "开始抽牌",
      secondaryCta: "先看看牌库",
      safetyMicro: "仅供自我反思与娱乐，不构成医疗、法律、财务或心理建议。",
      examplesLabel: "也可以从这几句开始：",
      emptyHint: "先写一句就好，也可以从上面的示例里挑一句。",
      stepsTitle: "怎么开始",
      steps: [
        { numeral: "Ⅰ", title: "写下问题", desc: "一句话也可以。" },
        { numeral: "Ⅱ", title: "洗牌抽牌", desc: "深呼吸三次，牌在手里。" },
        { numeral: "Ⅲ", title: "读一份不吓人的解读", desc: "牌面、含义、一件小事、一个问题。" }
      ],
      spreadTitle: "选一个深度",
      spreadSub: "第一次来，建议从一张牌开始。",
      spreadPick: "选这个",
      dailyTitle: "每日一问",
      dailySub: "一个写作提示，不预测，也不催你天天回来。",
      dailyCta: "带着这个问题去问",
      trustTitle: "方法与边界",
      trustLines: [
        "牌面来自 1909 年公版韦特塔罗，78 张，未做风格化改写。",
        INTERPRETATION_NOTE,
        "塔罗不能替代医疗、法律、投资或心理专业意见。"
      ],
      trustLink: "了解完整方法"
    },

    /* ===== 定题 ===== */
    ask: {
      stepMeta: "TAROT · 第 1 步 / 共 3 步",
      title: "你想问什么？",
      subtitle: "一个具体的问题，比一个宏大的人生问题更有用。",
      inputLabel: "你想问什么？",
      inputPlaceholder: "例如：我要不要接这个 offer？",
      countSuffix: " / 120 字",
      topicsLabel: "话题",
      topicsHint: "可以不选",
      examplesLabel: "还可以这样问：",
      examples: [
        "如果我不做这个决定，三个月后我会后悔吗？",
        "这段关系里，我真正在害怕的是什么？",
        "我现在最该放下的期待是什么？"
      ],
      next: "下一步",
      clear: "清空",
      cleared: "已清空问题。",
      emptyHint: "先写一句就好，也可以点上面的示例问法。"
    },

    /* ===== 选阵 ===== */
    spread: {
      stepMeta: "TAROT · 第 2 步 / 共 3 步",
      title: "选一个深度",
      subtitle: "第一次来，建议从一张牌开始。",
      defaultId: "three",
      cta: "进入仪式",
      changeQuestion: "换一个问题",
      deepBadge: "深读",
      ctaHint: "你随时可以退出，问题会替你留着。",
      meta: {
        one: {
          fit: "此刻最需要看见的",
          desc: "只抽一张。适合你已经有倾向、只想确认一下的时候。"
        },
        three: {
          fit: "想看事情的来龙去脉",
          desc: "现状 · 阻碍 · 指引。适合事情有点复杂的时候。"
        },
        five: {
          fit: "想深读一次",
          desc: "五个位置，把一件事拆开慢慢看。"
        }
      }
    },

    /* ===== 仪式 ===== */
    ritual: {
      exit: "退出仪式",
      progress: ["洗牌", "切牌", "抽牌"],
      guide: "深呼吸三次，把问题留在心里。",
      leaveHint: "你随时可以退出，问题会替你留着。",
      deckLabel: "牌堆，按住向右切开，或按 Enter 自动切牌",
      shuffleCta: "洗牌",
      shuffling: "牌在手里，先深呼吸。",
      cutCta: "切牌",
      cutHint: "按住牌堆上半叠向右拖，或点「切牌」。",
      cutAutoHint: "按住牌堆向右拖，或点「切牌」自动切。",
      cutState: "牌分成两叠了。",
      cutSettling: "两叠正在分开。",
      expandCta: "展开牌面",
      expandState: "牌面已经展开，从任一行点选。",
      drawCta: "抽一张",
      drawState: "点一张牌背抽取；再点已选牌可放回。",
      finishCta: "完成，翻开",
      remaining: "还差 {count} 张",
      drawnAnnounce: "已抽到：{card}，{orientation}。",
      drawCount: "已选 {count} / {total}",
      exitTitle: "要离开吗？",
      exitBody: "问题会替你留着。",
      exitContinue: "继续",
      exitQuit: "退出",
      ready: "牌已经抽好。",
      upperLabel: "上堆",
      lowerLabel: "下堆",
      upperGroup: "上堆牌列",
      lowerGroup: "下堆牌列",
      fanCardLabel: "{row}第 {index} 张，背面朝上",
      fanCardPicked: "{row}第 {index} 张，已选",
      trayCardLabel: "放回{row}第 {index} 张",
      selectedAnnounce: "已选第 {count} 张（{row}）。",
      returnAnnounce: "已放回{row}第 {index} 张。",
      cutAnnounce: "牌分成两叠了。",
      expandAnnounce: "两叠已经展开。",
      cutReflowAnnounce: "牌回到一叠。"
    },

    /* ===== 揭示 ===== */
    reveal: {
      wait: "先别急着解释。",
      skip: "跳过仪式",
      skipped: "已跳过揭示。",
      cta: "读这份解读",
      announce: "已翻开：{card}，{orientation}。",
      hint: "牌已经翻开，慢慢看。"
    },

    /* ===== 解读 ===== */
    reading: {
      sectionTitles: {
        summary: "这组牌在回答什么",
        cardNotes: "逐张看",
        synthesis: "三张牌连起来",
        action: "一件可行动的小事",
        reflection: "留给你的问题"
      },
      sectionLabels: {
        summary: "01",
        cardNotes: "02",
        synthesis: "03",
        action: "04",
        reflection: "05"
      },
      positionPrefix: "「{position}」位置上是",
      orientation: { upright: "正位", reversed: "逆位" },
      modeRule: "规则引擎生成",
      modeAI: "规则解读 + AI 进一步解析",
      save: "保存这次",
      saved: "已保存",
      savedNote: "已保存这次解读。",
      saveFailed: "浏览器没有允许保存。可以检查隐私模式或存储设置。",
      reDraw: "再抽一次",
      delete: "删除",
      deleteConfirmTitle: "删除后无法恢复。确定吗？",
      deleteConfirmYes: "删除",
      deleteCancel: "取消",
      deleted: "已删除。",
      backToJournal: "回到我的记录",
      invalidTitle: "这次解读不在这里了。",
      invalidBody: "可能是你删除了这条记录，或换了一个浏览器。可以重新抽一次。",
      startOver: "重新抽一次",
      questionLabel: "你问",
      topicPrefix: "话题：",
      spreadPrefix: "牌阵：",
      summaryAria: "牌面摘要",
      actionNote: "今天或这周可以试着做的一件小事。",
      reflectionNote: "一个留给你的问题，不急着回答。",
      progressAria: "阅读进度"
    },

    /* ===== 我的记录 ===== */
    journal: {
      title: "我的记录",
      intro: "每次保存的解读都会留在这台设备上，按时间从新到旧排列。",
      emptyAction: "开始抽牌",
      open: "打开",
      delete: "删除",
      deleteConfirm: "删除后无法恢复。确定吗？",
      deleteYes: "删除",
      deleteCancel: "取消",
      deleted: "已删除这次记录。",
      savedAt: "保存于",
      countNote: "最多保留 50 条记录；清理浏览器数据会一并清除。",
      noQuestion: "没有写下问题",
      cardsAria: "这次抽到的牌"
    },

    /* ===== 牌库 ===== */
    cards: {
      title: "牌库",
      intro: "78 张公版韦特塔罗。它们不是答案，是一组可以慢慢熟悉的象征。",
      searchLabel: "搜索牌名或关键词",
      searchPlaceholder: "例如：星星 / Star / 希望",
      filters: {
        all: "全部",
        major: "大阿卡纳",
        wands: "权杖",
        cups: "圣杯",
        swords: "宝剑",
        pentacles: "星币"
      },
      count: "{count} 张",
      empty: "没有找到这张牌。换个关键词试试。",
      detailBack: "返回牌库",
      upright: "正位",
      reversed: "逆位",
      imagery: "牌面",
      keywords: "关键词",
      element: "元素",
      planet: "行星",
      numeralLabel: "编号",
      safetyTitle: "边界",
      detailAria: "牌面"
    },

    /* ===== 方法与边界 ===== */
    method: {
      title: "方法与边界",
      intro:
        "星烛是一间给成年人自我对话的阅览室。它用塔罗牌帮你把心里那件事看清楚一点，而不是替你预测或决定。",
      sections: [
        {
          title: "牌面从哪里来",
          lines: [
            "站内 78 张牌面来自 1909 年出版的韦特塔罗（Rider-Waite-Smith）：Pamela Colman Smith 绘制，A. E. Waite 指导，William Rider & Son 出版。这套作品已进入公有领域。",
            "牌图在页面中保持 1:1.72 的原始比例，不裁切、不拉伸、不做风格化滤镜；牌背是本产品自绘的星盘图案。这里不使用任何商用牌组、二创牌组或来源不明的图片。",
            "牌面公版说明与 Wikimedia Commons 文件页一致；「Rider-Waite」与「Rider-Waite-Smith」是 U.S. Games Systems, Inc. 的注册商标，本站不以该名称作为产品名。"
          ]
        },
        {
          title: "解读是怎么生成的",
          lines: [
            "这份解读默认由站内按牌义规则生成；如果你选择接入模型，解读将由 AI 生成。它只是提供一个新视角，不是真人占卜，也不替你做出决定。",
            "默认解读使用站内 78 张牌的原创改写牌义、牌阵位置与话题模板组合生成；不编造牌义，逆位只描述为受阻、向内、延迟或需要调整。",
            "两种方式都不是真人占卜师口述，也不代表确定的事实。"
          ]
        },
        {
          title: "我们不做的事",
          lines: [
            "不承诺结果，不卖任何声称能改变结果的服务，不用恐惧推动你付费。",
            "不做诱导每天回来查看的打卡模块，不制造上瘾。",
            "不收集问题原文做分析，不接入第三方行为追踪。"
          ]
        },
        {
          title: "什么不能问塔罗",
          lines: [
            "医疗、法律、投资与心理危机四类问题，塔罗不能给出专业答案。",
            "遇到这类问题，解读会收敛并建议你咨询专业人士；如果涉及自伤或伤人的念头，请优先联系身边可信赖的人或当地的专业心理援助机构。",
            "你随时可以停下，也可以删除这次记录。"
          ]
        },
        {
          title: "牌义与致谢",
          lines: [
            "站内牌义为原创改写，事实基础来自 1910 年 A. E. Waite《The Pictorial Key to the Tarot》的公版原文与传统韦特牌义；数据结构整理时参考了 ekelen/tarot-api、MarketingPipeline/Tarot.js（MIT）、LindseyB/tarot-api（MIT）、omararafah50/tarotui（MIT）与 krates98/tarotcardapi 等公开项目。",
            "牌图经 Wikimedia Commons 公版文件页核对，本地文件经由开源仓库 krates98/tarotcardapi 获取；图像本身为 1909 年公版作品。",
            "字体使用 Fraunces 与 Inter（SIL Open Font License 1.1），本地自托管，不向第三方字体服务发请求。"
          ]
        }
      ],
      faqTitle: "常见问题",
      faqs: [
        {
          q: "塔罗准不准？",
          a: "塔罗不是预测工具。它更像一面镜子：牌面给出一个结构，让你把模糊的感受说清楚。准不准取决于它是否帮你看见了自己原本忽略的东西。"
        },
        {
          q: "我的问题会被别人看到吗？",
          a: "你写下的问题与记录只保存在这台设备的浏览器里，不会上传到我们的服务器。你可以随时在「我的记录」里删除。"
        },
        {
          q: "没有 API 密钥会怎样？",
          a: "没有密钥也能走完全流程。解读由站内规则引擎即时生成，内容完整；密钥只是在解读页提供一个可选的、更进一步的 AI 解析。"
        },
        {
          q: "为什么逆位不做警示渲染？",
          a: "逆位在这套体系里表示受阻、向内、延迟或需要调整，不是惩罚。把逆位渲染成危险信号会制造恐惧，这不是我们想做的事。"
        },
        {
          q: "我的 DeepSeek 密钥存在哪里？",
          a: "只保存在当前标签页的 sessionStorage 里，关闭标签页即清除。它不会写入记录、不会出现在网址里，也不会发到本站的服务器；解析请求由你的浏览器直接发送给你选择的模型服务。"
        }
      ]
    },

    /* ===== 隐私 ===== */
    privacy: {
      title: "隐私",
      intro: "这个页面说明星烛如何处理你的数据。原则很简单：问题属于你，默认只留在这台设备上。",
      sections: [
        {
          title: "问题与记录",
          lines: [
            "你写下的问题草稿、抽牌结果与解读记录保存在这台设备的浏览器 localStorage 里。",
            "星烛没有后端服务器，这些内容不会上传到我们这里。清理浏览器数据会一并清除它们。"
          ]
        },
        {
          title: "AI 密钥与解析请求",
          lines: [
            "如果你在解读页选择接入自己的 DeepSeek 密钥，密钥只保存在当前标签页的 sessionStorage 中，关闭标签页即清除。",
            "只有你主动点击「开始解析」时，才会把问题、话题、牌阵与牌面信息发送给 DeepSeek；请求从你的浏览器直接发出，不经过本站服务器。",
            "密钥不会写入记录、不会出现在网址里、不会作为日志内容保存；你可以随时在面板里清除它。"
          ]
        },
        {
          title: "我们不做的事",
          lines: [
            "不接入第三方行为分析脚本，不做跨站追踪，不做社交裂变分享。",
            "不把问题原文上报或用于训练。"
          ]
        }
      ],
      clearTitle: "清除本机数据",
      clearDesc: "清除这台浏览器里保存的问题草稿、解读记录与当前标签页里的密钥。清除后无法恢复。",
      clearButton: "清除本机数据",
      clearConfirm: "确定清除？此操作无法恢复。",
      clearConfirmYes: "确认清除",
      clearCancel: "取消",
      clearDone: "已清除这台设备上保存的问题、记录与密钥。"
    },

    /* ===== 可选 DeepSeek 解析 ===== */
    ai: {
      entry: "想再听一个角度？",
      panelTitle: "再听一个角度（可选）",
      intro: "不接入也能读完上面的解读。想多一个视角时，用自己的模型再读一次。",
      techSummary: "会发送什么？",
      dataNotice:
        "会把你的问题、话题、牌阵与牌面信息发送给 DeepSeek（api.deepseek.com）。不发送其他内容。",
      keyLabel: "模型密钥（只留在这个标签页）",
      keyPlaceholder: "填写你的密钥",
      keyHint: "关闭标签页即清除，不会写入记录或日志。",
      providerNote: "密钥只保存在当前标签页的 sessionStorage；解析请求由你的浏览器直接发送给 DeepSeek。",
      start: "用自己的模型再读一遍",
      starting: "正在请求模型…",
      success: "另一个角度已经生成。它是对规则解读的补充，不是结论。",
      failed: "AI 这次没有给出可用的内容。规则解读还在，可以再试一次。",
      parseError: "AI 这次返回的内容格式不对。规则解读还在，可以再试一次。",
      incompleteError: "AI 这次没有写完整。规则解读还在，可以再试一次。",
      needKey: "先填写你的模型密钥。",
      clear: "清除密钥",
      cleared: "已清除当前标签页里的密钥。",
      resultTitle: "另一个角度",
      resultNote: "下面这段由模型生成，供参考，不是结论。",
      /* AI 结果区独立短标签：不复用六段的编号标题 */
      resultLabels: {
        summary: "整体",
        action: "可以做的",
        reflection: "留给你的问题"
      },
      rulePanelTitle: "规则解读",
      retry: "重试",
      close: "收起面板"
    },

    /* 牌阵显示元数据（名称 / 张数 / 位置来自数据文件） */
    spreadMeta: {
      one: { fit: "此刻最需要看见的", desc: "只抽一张。适合你已经有倾向、只想确认一下的时候。" },
      three: { fit: "想看事情的来龙去脉", desc: "现状 · 阻碍 · 指引。适合事情有点复杂的时候。" },
      five: { fit: "想深读一次", desc: "五个位置，把一件事拆开慢慢看。" }
    },

    dailyQuestions: [
      "今天有什么事，你其实已经知道答案了？",
      "你最近一次说「没事」，其实在掩盖什么？",
      "如果没有人会评价你，你更想选哪一个？",
      "这件事里，你真正害怕失去的是什么？",
      "你现在最想被谁理解？为什么是这个人？",
      "如果只做一件小事，今天就能让局面松一点，那会是什么？",
      "你正在等待的，是机会，还是一个不用做决定的理由？"
    ],

    topics: [
      { id: "relationship", label: "关系" },
      { id: "career", label: "事业" },
      { id: "choice", label: "选择" },
      { id: "self", label: "自我" },
      { id: "other", label: "其他" }
    ],

    notFound: {
      eyebrow: "404",
      title: "这个页面不在这里。",
      body: "可能是链接写错了。回到首页，或者从开始抽牌重新开始。",
      actions: [
        { label: "回到首页", href: "#/" },
        { label: "开始抽牌", href: "#/ask" }
      ]
    }
  };
})();
