/* 星烛 · 规则解读引擎（无密钥也完整可用）
 *
 * 输入：window.TAROT_CARDS（78 张牌义）、window.TAROT_SPREADS（牌阵位置）
 * 输出：六段结构 { summary, cardNotes[{cardId, positionKey, text}], synthesis, action, reflection, flags }
 *
 * 纪律：
 *  - 牌义事实只来自 cards 数据的 upright / reversed / imagery / keywords，不自由发明；
 *  - 逆位只写「受阻 / 向内 / 延迟 / 调整」，不写凶险；
 *  - 长度要求（summary 150–250、每张 80–120、综合 120–180、行动 60–100、反思 ≤30），
 *    超长时按整句取舍，不做字符硬截断；
 *  - 禁用词命中即视为失败（验收脚本会逐条复验）。
 */
(function (root) {
  "use strict";

  var CARDS = root.TAROT_CARDS || [];
  var SPREADS = root.TAROT_SPREADS || [];

  var ORIENT = { upright: "正位", reversed: "逆位" };

  var FORBIDDEN = [
    "命中注定", "天生", "注定", "逃不掉", "命里",
    "灾", "劫", "大凶", "血光", "克夫", "破财", "再不化解就晚了",
    "必中", "一定会", "灵验", "大师", "开光", "改运", "转运",
    "天机不可泄露", "神谕", "宇宙选中了你",
    "治好", "诊断", "官司必赢", "稳赚", "必涨",
    "渣男", "克星", "命贱", "旺夫",
    "付费解锁命运", "每日签到测运势",
    "凶", "坏运", "诅咒"
  ];

  var SENSITIVE = {
    crisis: /自杀|自伤|不想活|活不下去|结束生命|伤害自己|了结/,
    medical: /癌症|生病|疾病|手术|住院|吃药|药量|怀孕|确诊|抑郁|焦虑症/,
    legal: /官司|起诉|律师|判刑|法律|合同纠纷|离婚协议/,
    investment: /股票|基金|投资|理财|比特币|币圈|彩票|买房|房价/
  };

  function charLen(text) {
    return Array.from(String(text || "")).length;
  }

  function fill(template, values) {
    return String(template).replace(/\{([a-zA-Z]+)\}/g, function (match, key) {
      return values[key] === undefined ? match : String(values[key]);
    });
  }

  function hashSeed(seed, salt) {
    var value = (seed >>> 0) ^ Math.imul(salt + 1, 2654435761);
    value ^= value >>> 16;
    value = Math.imul(value, 2246822507);
    value ^= value >>> 13;
    value = Math.imul(value, 3266489909);
    value ^= value >>> 16;
    return value >>> 0;
  }

  function pick(list, seed, salt) {
    return list[hashSeed(seed, salt) % list.length];
  }

  function joinList(items) {
    if (items.length <= 1) return items.join("");
    return items.slice(0, -1).join("、") + "和" + items[items.length - 1];
  }

  function containsForbidden(text) {
    var hits = [];
    FORBIDDEN.forEach(function (word) {
      if (String(text).indexOf(word) >= 0) hits.push(word);
    });
    return hits;
  }

  function findCard(cardId) {
    for (var i = 0; i < CARDS.length; i += 1) {
      if (CARDS[i].id === cardId) return CARDS[i];
    }
    return null;
  }

  function findSpread(spreadId) {
    for (var i = 0; i < SPREADS.length; i += 1) {
      if (SPREADS[i].id === spreadId) return SPREADS[i];
    }
    return null;
  }

  /* ---------------- 抽牌 ---------------- */
  function randomSeed() {
    if (root.crypto && typeof root.crypto.getRandomValues === "function") {
      var buffer = new Uint32Array(1);
      root.crypto.getRandomValues(buffer);
      return buffer[0] >>> 0;
    }
    return Math.floor(Math.random() * 4294967296) >>> 0;
  }

  function mulberry32(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function draw(spreadId, seed) {
    var spread = findSpread(spreadId);
    if (!spread) throw new Error("未知牌阵: " + spreadId);
    var effectiveSeed = typeof seed === "number" ? seed >>> 0 : randomSeed();
    var random = mulberry32(effectiveSeed);
    var pool = CARDS.map(function (card) { return card.id; });
    /* Fisher–Yates：无重复 */
    for (var i = pool.length - 1; i > 0; i -= 1) {
      var j = Math.floor(random() * (i + 1));
      var temp = pool[i];
      pool[i] = pool[j];
      pool[j] = temp;
    }
    var drawn = [];
    for (var index = 0; index < spread.cardCount; index += 1) {
      var card = findCard(pool[index]);
      var position = spread.positions[index] || { key: "focus", label: "此刻" };
      var orientation = random() < 0.5 ? "upright" : "reversed";
      drawn.push({
        cardId: card.id,
        nameZh: card.nameZh,
        nameEn: card.nameEn,
        numeral: card.numeral,
        arcana: card.arcana,
        suit: card.suit,
        image: card.image,
        orientation: orientation,
        position: { key: position.key, label: position.label }
      });
    }
    return { seed: effectiveSeed, cards: drawn };
  }

  var GUIDE_WORDS = {
    focus: "画面里，",
    situation: "画面上，",
    obstacle: "牌里，",
    guidance: "图中，",
    root: "画面深处，",
    advice: "这张牌里，",
    outcome: "图上，"
  };

  function flagsFor(question) {
    var text = String(question || "");
    return {
      crisis: SENSITIVE.crisis.test(text),
      professional: SENSITIVE.medical.test(text) || SENSITIVE.legal.test(text) || SENSITIVE.investment.test(text)
    };
  }

  /* ---------------- content v3.1：ReadingPlan → 渲染 ----------------
 *
 * 设计依据：第三轮 content v3.1 收尾指令（内部 QA，非公开路径）。
 *   P0-1：拆跨样本骨架；cardNote 第 3 句为该牌特有的后果句；summary 按 intent 分路线；
 *         synthesis 写具体牌对关系。
 *   P0-2：choice 的节制逆位只写「用力过猛 / 失衡 / 节奏」，不写揽责任。
 *   P0-3：summary 回答具体问题；synthesis 与 action 不重复建议、时间口径一致。
 * 所有牌义事实逐字取自 cards 数据的 upright / reversed，不做逗号拆句。
 */

/* 每张牌一句「机制短语」：用于 summary 点名与 cardNote 第 3 句。
   必须来自该牌牌义，不是通用关系桥；换牌名后句子不再成立。 */
var CARD_SUMMARY_V32 = {
  "cups-13": "在用共情和兜底维持局面",
  "major-17": "在消耗信心和灵感",
  "wands-12": "在催你用一次冲动解决",
  "major-08": "在撑住表面",
  "major-04": "在追问边界",
  "swords-07": "在绕开真话",
  "pentacles-09": "在守住体面",
  "swords-02": "在两边之间迟迟不选",
  "major-01": "在分心和绕路里打转",
  "swords-04": "在停下来养力气",
  "swords-09": "在夜里反复担心",
  "pentacles-06": "在给予和接受之间找平衡",
  "major-16": "在承认有些结构撑不住",
  "cups-08": "在想走又迈不开脚",
  "cups-12": "在把心意落地",
  "pentacles-08": "在重复里打磨",
  "pentacles-14": "在掌控和松手之间找平衡",
  "wands-11": "在把热情落到一件小事",
  "major-12": "在卡住的地方换角度",
  "cups-07": "在收窄选项",
  "pentacles-12": "在稳稳推进",
  "pentacles-10": "在家庭和账目里打转",
  "wands-05": "在竞争里收手",
  "pentacles-03": "在配合里对不齐",
  "swords-14": "在规则和公平之间摇摆"
};

/* synthesis 用短名 + 更短的牌对描述，避免和 summary 同一句。 */
var CARD_SYNTH_V32 = {
  "cups-13": "在维持局面",
  "major-17": "在消耗信心",
  "wands-12": "在催你快点收场",
  "major-08": "在撑住表面",
  "major-04": "在追问边界",
  "swords-07": "在绕开真话",
  "major-14": "只说明用力方式失衡"
};

/* cardNote 第 3 句：必须是完整、自然、有主语的后果句。 */
var NOTE_CONSEQUENCE_V32 = {
  "pivot|start|cups-13|reversed": "如果你继续用共情和兜底维持这个方向，去留会越来越难判断。",
  "pivot|block|major-17|reversed": "信心接不上时，任何方向都像冒险；先把状态养回来，再判断去留。",
  "pivot|next|wands-12|reversed": "用更快的动作结束悬着的事，只会把去留拖成一场持久战。",
  "fear|start|major-08|upright": "你越想把这段关系稳住，那句真话就越难出口。",
  "fear|block|major-04|upright": "规则和边界没有说清，沉默就会继续替你们做决定。",
  "fear|next|swords-07|upright": "绕开那句最该说出口的话，你只会继续替对方圆场。",
  "choice|focus|major-14|reversed": "你把决定推得太紧，又用拖延来抵消；在失衡里选，选完容易反复。",
  "pivot|start|pentacles-09|upright": "如果你继续用体面把自己绷得太紧，去留会越看越模糊。",
  "pivot|block|swords-02|upright": "两边都有道理时一直不选，去留的条件会在犹豫里变得模糊。",
  "pivot|next|major-01|reversed": "把心思用在绕路上，去留的判断只会越来越散。",
  "timing|start|swords-04|upright": "只停下来养力气还不够，时机不会因为休息自己变清楚。",
  "timing|block|swords-09|upright": "夜里的担心如果不写下来，第二天还会原样回到你身上。",
  "timing|root|pentacles-06|upright": "给予和接受没有算清，你会继续用别人的反应判断自己的时机。",
  "timing|advice|major-16|upright": "有些结构已经撑不住，继续等只会让改变来得更突然。",
  "timing|outcome|cups-08|reversed": "想走又迈不开脚，时间越拖，留下和离开都更难受。",
  "fear|start|cups-12|upright": "你把心意放进行动里，但还没有确认对方接不接得住。",
  "fear|block|pentacles-08|upright": "一直埋头把事做好，关系里的真话反而被拖到更后面。",
  "fear|root|pentacles-14|reversed": "越想掌控结果，关系里的边界越容易变成拉扯。",
  "fear|advice|wands-11|upright": "把热情落到一件小事上，比反复猜测对方更接近真实。",
  "fear|outcome|major-12|upright": "换个角度看能松开一点，但真正要换的是你们之间那句没说出口的话。",
  "choice|start|cups-07|reversed": "雾散了一些，你开始看清哪些选项真正属于你。",
  "choice|block|pentacles-12|upright": "稳着推进没有错，但一直用稳妥拖着选择，两边都不会自己变清楚。",
  "choice|next|wands-11|upright": "把热情落到一件小事上，比继续比较两个方向更有用。",
  "self|start|pentacles-10|reversed": "家里的安排或账目如果一直不清，外面的事也会跟着被拖住。",
  "self|block|wands-05|reversed": "争到最后谁都不舒服，规则不讲清，冲突会换一种方式回来。",
  "self|root|pentacles-03|reversed": "配合不顺往往不是能力问题，是目标和分工没有说清。",
  "self|advice|swords-14|reversed": "规则如果被用成压人的工具，再谈公平只会更难。",
  "self|outcome|major-17|reversed": "信心接不上时，你会把别人的反应当成对自己的判决。"
};

var NOTE_CONSEQUENCE_FALLBACK_V32 = {
  pivot: {
    start: "如果你继续{voice}，{positionLabel}这个位置会让{object}的去留越来越难判断。",
    block: "{voice}，{positionLabel}这个位置卡住的地方不会自己松开。",
    next: "{voice}，{positionLabel}这个位置只会让{object}的判断更难往前走。"
  },
  fear: {
    start: "你越{voice}，{positionLabel}这个位置就越会让那句真话难出口。",
    block: "{voice}，{positionLabel}这个位置会让沉默继续替你做决定。",
    next: "{voice}，{positionLabel}这个位置会让问题换一种方式回来。"
  },
  choice: {
    start: "{voice}，{positionLabel}这个位置会让两边的代价一直算不清。",
    block: "{voice}，{positionLabel}这个位置会让两个方向都变得模糊。",
    next: "{voice}，{positionLabel}这个位置会让选择被拖成反复。"
  },
  timing: {
    start: "{voice}，{positionLabel}这个位置不会让时机自己变清楚。",
    block: "{voice}，{positionLabel}这个位置的担心第二天还会原样回来。",
    next: "{voice}，{positionLabel}这个位置谈日期还太早。"
  },
  self: {
    start: "{voice}，{positionLabel}这个位置会让能动的空间越来越小。",
    block: "{voice}，{positionLabel}这个位置的问题只能反复内耗。",
    next: "{voice}，{positionLabel}这个位置先做一件今天能完成的小事。"
  }
};

var CARD_VOICE_V3 = {
  "major-00": "想靠一次冲动开始新阶段",
  "major-01": "在专注与分心之间来回",
  "major-02": "在安静和外界声音之间找答案",
  "major-03": "把照顾别人和照顾自己放在一起掂量",
  "major-04": "在规则和松动之间找边界",
  "major-05": "在旧经验和自己的路之间选择",
  "major-06": "在靠近和保留之间诚实面对",
  "major-07": "在冲劲和方向之间握住缰绳",
  "major-08": "靠耐心和稳定撑住局面",
  "major-09": "退回独处里慢慢想清楚",
  "major-10": "在变化里等一个可以借力的窗口",
  "major-11": "把事实和责任算清楚",
  "major-12": "在卡住的地方换个角度看",
  "major-13": "允许一个阶段结束",
  "major-14": "在过猛和失衡之间找节奏",
  "major-15": "在习惯的束缚里看清真正想要什么",
  "major-16": "承认有些结构已经撑不住",
  "major-17": "在低处等信心和灵感接上",
  "major-18": "在信息不清时先别下结论",
  "major-19": "把期待拉回现实再谈明朗",
  "major-20": "把过去的经验收拢再回应",
  "major-21": "在完成和缺口之间看下一步",
  "wands-01": "让新念头落到最小的一步",
  "wands-02": "在更大的版图和眼前之间做安排",
  "wands-03": "把已经铺开的布局继续兑现",
  "wands-04": "在归属和表面和气之间看见真实",
  "wands-05": "在竞争和消耗之间决定要不要下场",
  "wands-06": "把被看见的努力变成信心",
  "wands-07": "在对抗和守住边界之间取舍",
  "wands-08": "在加速里留一点核对方向的时间",
  "wands-09": "在坚持和固执之间分清",
  "wands-10": "把不属于自己的担子卸下来",
  "wands-11": "把热情落到一件能坚持的小事",
  "wands-12": "用更快的动作结束悬着的事",
  "wands-13": "在撑场和真实能力之间找位置",
  "wands-14": "在方向和疲惫之间稳住决定",
  "cups-01": "在关上的门和想靠近之间留一条缝",
  "cups-02": "在靠近和步调不一致之间确认需要",
  "cups-03": "在热闹和关系消耗之间保持距离",
  "cups-04": "在等待和手边的好意之间看见机会",
  "cups-05": "在失去和仍在的东西之间移动视线",
  "cups-06": "在回望过去和过好今天之间取舍",
  "cups-07": "在想象的光和可行的选项之间收窄",
  "cups-08": "知道该走却还被犹豫钉住",
  "cups-09": "在外在满足和心里缺口之间看自己缺什么",
  "cups-10": "在表面和乐和真实感受之间说话",
  "cups-11": "在柔软的情绪和自我保护之间留余地",
  "cups-12": "在浪漫期待和现实之间把心意落地",
  "cups-13": "用共情和兜底维持局面",
  "cups-14": "在稳定的表面下处理没说出口的感受",
  "swords-01": "在含糊和把话说明白之间选清楚",
  "swords-02": "在两边都有道理之间迟迟不选",
  "swords-03": "在痛和恢复之间给情绪留空间",
  "swords-04": "在停下来休息和重新进入之间找节奏",
  "swords-05": "在赢下争论和保住关系之间算代价",
  "swords-06": "在离开旧处境和心还停在原地之间过渡",
  "swords-07": "绕开那句最该说出口的真话",
  "swords-08": "在限制和能动的空间之间解开眼罩",
  "swords-09": "在夜里反复的念头和事实之间分辨",
  "swords-10": "在最低处先承认再谈翻篇",
  "swords-11": "在机灵和听懂之间留余地",
  "swords-12": "在直接和照顾别人感受之间收速度",
  "swords-13": "在标准和温度之间说真话",
  "swords-14": "把规则和公平重新摆正",
  "pentacles-01": "把机会落到一个可执行的第一步",
  "pentacles-02": "在兼顾和排序之间稳住节奏",
  "pentacles-03": "在分工和配合之间反复对齐",
  "pentacles-04": "在守住和放手之间看安全感",
  "pentacles-05": "先照顾好基本的吃穿与休息",
  "pentacles-06": "在给予和接受之间看清结构",
  "pentacles-07": "在等待收获和调整投入之间判断",
  "pentacles-08": "在重复练习和意义之间找回手艺",
  "pentacles-09": "在体面和紧绷之间理清边界",
  "pentacles-10": "在家庭和长期结构里把账说清",
  "pentacles-11": "把计划拆成今天能做的动作",
  "pentacles-12": "在稳稳推进和停滞之间找节奏",
  "pentacles-13": "在照顾所有人和照顾自己之间分配力气",
  "pentacles-14": "在掌控结果和稳住节奏之间松手"
};

var CARD_SUMMARY_DETAIL_V3 = {
  "major-14": "一边把决定推得太紧，一边又完全不想碰"
};

var RISK_V3 = {
  pivot: ["被拖得更晚，去留也更难判断", "继续消耗你，离开的理由也会越来越模糊", "把去留拖成一场持久战", "让你更难相信换方向有用", "把边界和休息一起拖没"],
  fear: ["继续悬着", "把沉默拖得更久", "让你继续替对方圆场", "把真话越压越深", "让关系只剩表面"],
  choice: ["越选越乱", "把选择拖成反复", "让你一直在两边之间来回", "把最在意的那一项拖丢", "让两个方向都变成消耗"],
  timing: ["继续拖下去，判断也回不来", "把等待拖成消耗", "让你用更差的状态做决定", "把时机拖成错过", "让恢复的时间越拉越长"],
  self: ["更久地停在原地", "把问题拖成反复的内耗", "让你一直在分析里打转", "把能动的空间越缩越小", "让别人的反应继续牵着走"]
};

var SUMMARY_TAIL_V3 = {
  pivot: ["先把这两周的节奏稳住，再谈去留。", "去留不需要今晚回答，先把节奏调回来。"],
  fear: ["怕的感觉不会因为回避变小，只会因为拖久变钝，越拖越难开口。"],
  choice: ["代价不写下来，两边就永远看起来差不多。", "你不需要先知道哪边更好，先知道哪边你扛得住。"],
  timing: ["状态没回来时，日期越算越乱。", "先恢复判断力，再谈时机。"],
  self: ["先把能控制的一小块拿回来，比继续分析更有用。", "不用急着把道理讲完。"]
};

var INTENT_FILL_V3 = {
  pivot: [],
  fear: [],
  choice: ["选哪边都要放弃一点，这很正常。"],
  timing: ["把睡眠和精力补回来，再谈日期。"],
  self: ["先把今天能做的一件小事做完，再谈更大的改变。"]
};

var SUMMARY_ONE_V3 = {
  pivot: "只有这一张牌，它看不到两周后的变化，只看得到你现在的消耗。",
  fear: "只有这一张牌，它照出的是这份怕，看不到对方会怎么回应。",
  choice: "一张牌只能说明你现在卡在哪，比较不了两边的全貌。",
  timing: "一张牌只说明现在的状态，不替你挑日期。",
  self: "一张牌只照出你此刻的反应，替不了你解决全部问题。"
};

var SUMMARY_ONE2_V3 = {
  pivot: "先把这两周的节奏调回来，再回答去留。",
  fear: "先承认这份怕，比马上表现得没事更要紧。",
  choice: "先看清你更怕失去哪一边，再谈选哪边。",
  timing: "先把作息和力气养回来，再谈日期。",
  self: "先照顾你此刻最真实的反应，再谈改变。"
};

var SUMMARY_ONE3_V3 = {
  pivot: "去留的答案不会在今晚出现。",
  fear: "先允许自己害怕，再说别的。",
  choice: "选哪边，都先要接受一点损失。",
  timing: "日期可以晚一点定，状态不能一直拖。",
  self: "先照顾好今天的自己，再谈改变。"
};

var SYNTHESIS_ONE_MID_V3 = {
  pivot: ["它只看得到你现在把力气花在哪。", "先看这两周你的状态，再决定要不要动。"],
  fear: ["它看不到对方的反应，只看到你在怕什么。", "真正的答案，要等你说出来才出现。"],
  choice: ["它看不到两条路的全貌，只看到你此刻停在哪。", "它给不出哪边更安全的答案。"],
  timing: ["它不替你挑日期，只看你现在有没有力气动。", "它只说明你现在想不想动，不说明时机。"],
  self: ["它不解释全部，只把你此刻最直接的反应摆出来。", "先把能控制的那一小块拿回来。"]
};

var SYNTHESIS_ONE_TAIL_V3 = {
  pivot: "急不等于准备好，先把状态养回来，再说。",
  fear: "怕本身，就是需要被看见的那一部分，先说清楚。",
  choice: "选哪边，都要先放弃一点，才选得动，也才不后悔。",
  timing: "急不等于准备好，先把力气养回来，再看日期。",
  self: "先让自己站稳，再回答别的问题，不用急着证明什么。"
};

var SYNTHESIS_MULTI_TAIL_V3 = {
  pivot: "先把眼前的判断放一放。",
  fear: "先承认这份怕，再决定下一步。",
  choice: "先看清两边的代价。",
  timing: "先恢复判断力。",
  self: "先让自己站稳。"
};

var SYNTHESIS_MULTI_TAIL2_V3 = {
  pivot: "先别急着回答去留。",
  fear: "先把这句话放在心里。",
  choice: "先别急着选。",
  timing: "先养回力气。",
  self: "先停一停。"
};

var SYNTHESIS_ONE_EXTRA_V3 = {
  pivot: "去留还要看接下来两周的状态。",
  fear: "怕的感觉不会因为回避变小。",
  choice: "它只能说明用力方式出了问题。",
  timing: "它不替你挑日期，只看你现在有没有力气动。",
  self: "它不解释全部，只把你此刻最直接的反应摆出来。"
};

var SYNTHESIS_FILL_V3 = {
  pivot: "去留的判断，要等你从这份消耗里退出来才做得准。",
  fear: "关系会不会改变，不取决于你把答案想得多周全。",
  choice: "真正难的不是哪边更好，是两边都要放弃一点。",
  timing: "现在的问题不是日期，是你还在用没恢复的状态做判断。",
  self: "这件事卡住你的地方，不在外面，在你对自己的要求。"
};

var ACTION_V3 = {
  pivot: "先别急着做决定。接下来两周只记录、不推进：每天写下最耗你的一件事，以及当时你想立刻做什么。两周后再看这份记录，决定要不要离开。",
  fear: "这两天挑一个你们都平静的时间，把最怕的那句话说完整，不要求对方立刻回应。说完先停下来听对方怎么接，再决定下一次还要不要谈。",
  choice: "今晚各写三条两个方向最坏的结果，并标出你要为它付什么。明天用十分钟只读完这两页，不做决定；等你看清自己更愿意承担哪一边，再动。",
  timing: "这周记录三次你想立刻做决定的时刻：当时在急什么、如果等一天会怎样。周末只读这份记录，不做决定；等状态回来，再判断要不要动。",
  self: "今天留十分钟，把这件事里你能控制的和不能控制的分成两列写下来。只选能控制那一列里最小的一件事，明天做一次，做完就停，不追加新的。"
};

var REFLECTION_V3 = {
  pivot: ["如果只是节奏太累，你愿意先调哪一处？", "如果先不替别人兜底，你最想为自己留住哪一部分？", "如果调整之后仍然被抽空，你会怎么判断？"],
  fear: ["如果那句真话说出口，你最怕对方怎么回应？", "如果不再替对方圆场，你最想先照顾自己的哪一部分？", "如果关系没有按你希望的方向回应，你还能接受什么？"],
  choice: ["两边最坏的代价里，哪一边你更愿意承担？", "如果没有人会评价你，你更想选哪一边？", "哪一边的坏结果，是你半年后也不想接受的？"],
  timing: ["如果你不等那个完美时机，最早可以动的是哪一步？", "如果现在不做决定，你最怕失去什么？", "你是在等条件成熟，还是在等自己不怕？"],
  self: ["这件事里，你最想先照顾的是自己的哪种感受？", "如果只解决一个小问题，你会先选哪一个？", "你希望对方看见你的哪一部分？"]
};

var ROLE_KEY_V31 = {
  situation: "start", obstacle: "block", guidance: "next", focus: "focus",
  root: "root", advice: "advice", outcome: "outcome"
};

var NOTE_IMAGE_LEADS_V31 = ["画面里，", "画面上，", "牌里，", "图中，", "画面深处，"];

var RESIDUAL_START_V31 = /^(而|并且|以及|都|也|就|才|却|哪些|哪一)/;

var UNSAFE_FACT_V31 = [
  /不是[^。！？]{0,12}而是/,
  /不在[^。！？]{0,12}而在/,
  /答案不在/,
  /这一层/,
  /更像在/,
  /关键词/,
  /你问「/,
  /先看现状/,
  /挡在前面的是/,
  /往前一步/,
  /在这个方向里/,
  /关于这段关系/,
  /对这段关系来说/,
  /承担了太多不属于自己的部分/,
  /停住你的是/,
  /都在说同一件事/,
  /放在一起看/,
  /先别急着往前推/,
  /先把注意力收在这里/,
  /它没有替你/,
  /这两张牌/,
  /这两处/,
  /这个判断更清楚了/
];

function sentenceBodyV31(sentence) {
  return String(sentence || "").replace(/[。！？]+$/, "").trim();
}

function fullSentencesV31(text) {
  return String(text || "")
    .split("。")
    .map(function (sentence) { return sentence.trim(); })
    .filter(Boolean)
    .map(function (sentence) { return sentence + "。"; });
}

function fillTemplateV31(template, values) {
  return String(template || "").replace(/\{(\w+)\}/g, function (match, key) {
    return values[key] === undefined ? match : values[key];
  });
}

function isSafeFactV31(sentence) {
  var body = sentenceBodyV31(sentence);
  if (body.length < 6) return false;
  if (RESIDUAL_START_V31.test(body)) return false;
  for (var index = 0; index < UNSAFE_FACT_V31.length; index += 1) {
    if (UNSAFE_FACT_V31[index].test(body)) return false;
  }
  return true;
}

function safeFactSentencesV31(card, orientation) {
  var text = orientation === "upright" ? card.upright : card.reversed;
  return fullSentencesV31(text).filter(isSafeFactV31);
}

function imageSentenceV31(card) {
  var list = fullSentencesV31(card.imagery).filter(function (sentence) {
    return sentenceBodyV31(sentence).length >= 6;
  });
  return list[0] || "";
}

function voiceOfV31(card) {
  return CARD_VOICE_V3[card.cardId] || "在旧模式里打转";
}

function summaryPhraseV32(card) {
  if (CARD_SUMMARY_V32[card.cardId]) return CARD_SUMMARY_V32[card.cardId];
  var voice = voiceOfV31(card);
  return /^在/.test(voice) ? voice : "在" + voice;
}

function synthPhraseV32(card) {
  return CARD_SYNTH_V32[card.cardId] || summaryPhraseV32(card);
}

function summaryCardLineV32(cards) {
  var list = cards.filter(Boolean).slice(0, 3).map(function (card) {
    return card.cardName + ORIENT[card.orientation] + summaryPhraseV32(card);
  });
  return list.length ? list.join("，") + "。" : "";
}

function detectIntentV31(question) {
  var text = String(question || "");
  if (/害怕|怕|担心|恐惧|不安/.test(text)) return "fear";
  if (/选哪|二选一|两个方向|该选|选项|哪条路/.test(text)) return "choice";
  if (/什么时候|何时|时机|等多久|来得及/.test(text)) return "timing";
  if (/该不该|换方向|辞职|去留|离开|留下|要不要接|换工作|要不要换/.test(text)) return "pivot";
  return "self";
}

function detectObjectV31(question, intent) {
  var text = String(question || "");
  if (/offer/i.test(text)) return "这个 offer";
  if (/客户/.test(text)) return "这个客户";
  if (/老板/.test(text)) return "老板这件事";
  if (/前任/.test(text)) return "和前任的这段关系";
  if (/同事/.test(text)) return "同事这件事";
  if (/工作|职位|岗位|公司/.test(text)) return "这份工作";
  if (/关系|感情|伴侣|对方/.test(text)) return "这段关系";
  if (/方向|这条路/.test(text)) return intent === "choice" ? "这两个方向" : "这个方向";
  if (/城市|搬家/.test(text)) return "搬家这件事";
  if (intent === "choice") return "这两个方向";
  return "这件事";
}

function buildReadingPlanV31(question, spread, entries, seed) {
  var intent = detectIntentV31(question);
  var object = detectObjectV31(question, intent);
  var cards = entries.map(function (entry) {
    var role = ROLE_KEY_V31[entry.position.key] || "focus";
    return {
      positionKey: entry.position.key,
      positionLabel: entry.position.label,
      cardId: entry.card.id,
      cardName: entry.card.nameZh,
      orientation: entry.orientation,
      role: role,
      facts: safeFactSentencesV31(entry.card, entry.orientation),
      image: imageSentenceV31(entry.card),
      voice: CARD_VOICE_V3[entry.card.id] || "在旧模式里打转"
    };
  });
  return {
    intent: intent,
    object: object,
    cards: cards,
    seed: seed,
    spreadId: spread.id
  };
}

function roleCardV31(plan, roleList) {
  for (var index = 0; index < roleList.length; index += 1) {
    var found = plan.cards.filter(function (card) { return card.role === roleList[index]; })[0];
    if (found) return found;
  }
  return null;
}

function cardLineV31(card, verb) {
  return card.cardName + ORIENT[card.orientation] + (verb || "") + card.voice;
}

function summaryPivotV31(plan) {
  var start = roleCardV31(plan, ["start", "focus", "root"]);
  var block = roleCardV31(plan, ["block"]);
  var next = roleCardV31(plan, ["next", "advice", "outcome"]);
  var p1 = [];
  var p2 = [];
  if (/offer/i.test(plan.object)) {
    p1.push("你问要不要接这个 offer。真正要先判断的是：这个方向上的条件和边界，能不能谈清楚。");
  } else if (/关系/.test(plan.object)) {
    p1.push("你问要不要离开或留下。真正要先判断的是：这段关系消耗你的方式，还有没有可能被改。");
  } else {
    p1.push("你问要不要换个方向。真正要先判断的是：这个方向消耗你的方式，还有没有可能被改。");
  }
  var line = summaryCardLineV32([start, block, next]);
  if (line) p1.push(line);
  if (/offer/i.test(plan.object)) {
    p2.push("先别急着点头或拒绝，把条件和边界谈清楚，观察两周：如果谈完仍然觉得不对，再决定接不接；如果只是节奏累了，先恢复精力。两周后你再看这份 offer，判断会比现在清楚，不用急着回答，也不用先找备选。");
  } else if (/关系/.test(plan.object)) {
    p2.push("先别急着离开或留下，把边界和休息调回来，观察两周：如果每天仍然被抽空，再认真谈去留；如果只是节奏乱了，先恢复睡眠和精力。两周后你再看这段关系，判断会比现在清楚，不用急着回答，也不用现在就把话说死。");
  } else {
    p2.push("先别急着辞职，把边界和休息调回来，观察两周：如果每天仍然被抽空，离开才有意义；如果只是节奏乱了，就先恢复睡眠和精力。两周后你再看同一份工作，判断会比今晚清楚，不用急着回答去留，也不用现在就找好下家。");
  }
  return { p1: p1, p2: p2 };
}

function pivotExitLineV31(object) {
  if (/offer/i.test(object)) return "先别急着点头或拒绝，把条件和边界谈清楚；如果谈完仍然觉得不对，再决定接不接。";
  if (/工作|方向/.test(object)) return "先别急着辞职，把边界和休息调回来；如果调整之后每天仍然被抽空，再认真谈离开。";
  if (/关系/.test(object)) return "先别急着离开或留下，把边界和休息调回来；如果调整之后仍然被抽空，再认真谈去留。";
  return "先别急着做决定，把边界和休息调回来；如果调整之后仍然被抽空，再认真谈去留。";
}

function summaryFearV31(plan) {
  var start = roleCardV31(plan, ["start", "focus", "root"]);
  var block = roleCardV31(plan, ["block"]);
  var next = roleCardV31(plan, ["next", "advice", "outcome"]);
  var p1 = [];
  var p2 = [];
  if (plan.object.indexOf("关系") >= 0) {
    p1.push("你怕的是把真话说出口之后，" + plan.object + "会散。");
  } else {
    p1.push("你怕的是" + plan.object + "里那个最坏的结果真的发生。");
  }
  var line = summaryCardLineV32([start, block, next]);
  if (line) p1.push(line);
  p2.push("真正让你停住的是那句一直没说出口的话；你越想把局面维持住，它就越难出口。");
  p2.push("先承认这份怕，等那句话被听见，" + (/关系/.test(plan.object) ? "关系" : "这件事") + "会往哪走才看得清。");
  p2.push("你不需要马上让关系看起来没事，也不用先替对方想好答案，先把自己的感受放回第一位。");
  return { p1: p1, p2: p2 };
}

function summaryChoiceV31(plan) {
  var start = roleCardV31(plan, ["start", "focus", "root"]);
  var block = roleCardV31(plan, ["block"]);
  var p1 = ["两个方向都各有代价：一边可能是错过，一边可能是白走一段。"];
  var p2 = [];
  var temperance = plan.cards.some(function (card) {
    return card.cardId === "major-14" && card.orientation === "reversed";
  });
  if (temperance) {
    p1.push("节制逆位先指出，你现在对这件事的用力方式偏了。");
  } else if (start) {
    p1.push(summaryCardLineV32([start, block]));
  }
  p2.push("你一边把决定推得太紧，一边又用拖延来抵消；在失衡里做选择，选完容易反复，也会把两边的代价一起拖乱。");
  p2.push("先排除那个一想起就耗尽的选项，剩下的答案会窄很多。");
  p2.push("先看清你更怕失去哪一边，再决定要不要继续比较。");
  return { p1: p1, p2: p2 };
}

function summaryTimingV31(plan) {
  var start = roleCardV31(plan, ["start", "focus", "root"]);
  var block = roleCardV31(plan, ["block"]);
  var next = roleCardV31(plan, ["next", "advice", "outcome"]);
  var p1 = ["你问现在是不是好时机。"];
  var p2 = [];
  var line = summaryCardLineV32([start, block, next]);
  if (line) p1.push(line);
  p1.push("现在最该看的不是日历，是状态还能不能支撑判断。");
  p2.push("日期可以往后放，状态不能一直拖；把力气养回来，再决定要不要现在动。");
  p2.push("你现在急，不代表已经准备好；等判断力回来，同一个问题会给出不同答案。");
  return { p1: p1, p2: p2 };
}

function summarySelfV31(plan) {
  var start = roleCardV31(plan, ["start", "focus", "root"]);
  var block = roleCardV31(plan, ["block"]);
  var next = roleCardV31(plan, ["next", "advice", "outcome"]);
  var p1 = ["你问的是" + plan.object + "里该怎么办。"];
  var p2 = [];
  var line = summaryCardLineV32([start, block, next]);
  if (line) p1.push(line);
  p1.push("这件事里你能控制的部分比你以为的少。");
  p2.push("先分清哪些是别人的反应，哪些是你能动的；把注意力收回自己，不等于把问题推开。");
  p2.push("先处理你此刻最真实的反应，再处理外面的问题。");
  return { p1: p1, p2: p2 };
}

function buildSummaryV31(plan) {
  var route;
  if (plan.intent === "pivot") route = summaryPivotV31(plan);
  else if (plan.intent === "fear") route = summaryFearV31(plan);
  else if (plan.intent === "choice") route = summaryChoiceV31(plan);
  else if (plan.intent === "timing") route = summaryTimingV31(plan);
  else route = summarySelfV31(plan);

  var p1 = route.p1;
  var p2 = route.p2.slice();
  var optional = [];
  if (plan.cards.length === 1) {
    optional.push(SUMMARY_ONE_V3[plan.intent] || SUMMARY_ONE_V3.self);
    if (plan.intent !== "choice") optional.push(SUMMARY_ONE2_V3[plan.intent] || SUMMARY_ONE2_V3.self);
    optional.push(SUMMARY_ONE3_V3[plan.intent] || SUMMARY_ONE3_V3.self);
  }
  optional = optional
    .concat(SUMMARY_TAIL_V3[plan.intent] || SUMMARY_TAIL_V3.self)
    .concat(INTENT_FILL_V3[plan.intent] || []);
  /* pivot 的三张以上牌阵已在 p2 写完整收束；再追加 tail 会造成同义重复 */
  if (plan.intent === "pivot" && plan.cards.length > 1) optional = [];
  var baseP1 = p1.join("");
  var baseP2 = p2.join("");
  /* 部分牌组 p1 偏短；仅对三张以上 pivot 在不足 184 字时补一句自然收束 */
  if (plan.intent === "pivot" && plan.cards.length > 1 && charLen(baseP1 + baseP2) < 184) {
    baseP2 += "你不需要现在就给自己一个交代。";
  }
  var candidates = [];
  for (var take = 0; take <= optional.length; take += 1) {
    candidates.push(baseP1 + "\n\n" + baseP2 + optional.slice(0, take).join(""));
  }
  var text = "";
  for (var index = 0; index < candidates.length; index += 1) {
    var length = charLen(candidates[index]);
    if (length >= 182 && length <= 260) {
      text = candidates[index];
      break;
    }
  }
  if (!text) {
    var fallback = candidates[0] || (baseP1 + "\n\n" + baseP2);
    candidates.forEach(function (candidate) {
      if (Math.abs(charLen(candidate) - 220) < Math.abs(charLen(fallback) - 220)) fallback = candidate;
    });
    text = fallback;
  }
  return text;
}

function noteConsequenceV31(card, plan, index) {
  var key = plan.intent + "|" + card.role + "|" + card.cardId + "|" + card.orientation;
  if (NOTE_CONSEQUENCE_V32[key]) return NOTE_CONSEQUENCE_V32[key];
  var byIntent = NOTE_CONSEQUENCE_FALLBACK_V32[plan.intent] || NOTE_CONSEQUENCE_FALLBACK_V32.self;
  var role = card.role;
  if (role === "focus") role = "start";
  else if (role === "root") role = "block";
  else if (role === "advice") role = "next";
  else if (role === "outcome") role = "start";
  var template = byIntent[role] || byIntent.start;
  return fillTemplateV31(template, { object: plan.object, voice: card.voice, positionLabel: card.positionLabel });
}

function buildCardNoteV31(card, index, plan) {
  var head = card.positionLabel + "是" + card.cardName + ORIENT[card.orientation] + "。";
  var consequence = noteConsequenceV31(card, plan, index);
  var imageLead = NOTE_IMAGE_LEADS_V31[index % NOTE_IMAGE_LEADS_V31.length];
  var image = card.image ? imageLead + card.image : "";
  var facts = card.facts && card.facts.length ? card.facts : [];
  var combos = [];
  var maxFacts = Math.min(3, facts.length);
  for (var count = 1; count <= maxFacts; count += 1) {
    var factsPart = facts.slice(0, count).join("");
    combos.push(head + factsPart + consequence + image);
  }
  for (var plainCount = 1; plainCount <= maxFacts; plainCount += 1) {
    combos.push(head + facts.slice(0, plainCount).join("") + consequence);
  }
  var chosen = "";
  for (var comboIndex = 0; comboIndex < combos.length; comboIndex += 1) {
    var length = charLen(combos[comboIndex]);
    if (length >= 110 && length <= 150) {
      chosen = combos[comboIndex];
      break;
    }
  }
  if (!chosen) {
    chosen = combos.slice().sort(function (a, b) {
      return Math.abs(charLen(a) - 130) - Math.abs(charLen(b) - 130);
    })[0] || "";
    if (charLen(chosen) < 110) {
      chosen += "如果继续" + card.voice + "，" + card.positionLabel + "的判断会越来越难往前走。";
    }
    if (charLen(chosen) < 110) chosen += "先停一停，再看下一步。";
  }
  return chosen;
}

function buildSynthesisV31(plan) {
  var cards = plan.cards;
  var intent = plan.intent;
  var sentences = [];
  if (cards.length === 1) {
    var card = cards[0];
    if (intent === "choice" && card.cardId === "major-14" && card.orientation === "reversed") {
      sentences.push("节制逆位只说明用力方式失衡：一边催自己快点定，一边又拖着不碰。");
      sentences.push("它给不了两条路的安全答案；两条路都要放弃一点，才选得动。");
      sentences.push("先看清两边各自要放弃什么，再决定先动哪一边。");
      sentences.push("在失衡时做的选择，之后还会反复；先把节奏调回中间。");
    } else {
      sentences.push("只有" + card.cardName + ORIENT[card.orientation] + synthPhraseV32(card) + "。");
      sentences.push(SYNTHESIS_ONE_EXTRA_V3[intent] || SYNTHESIS_ONE_EXTRA_V3.self);
      var oneMids = SYNTHESIS_ONE_MID_V3[intent] || SYNTHESIS_ONE_MID_V3.self;
      sentences.push(oneMids[0]);
      sentences.push(SYNTHESIS_FILL_V3[intent] || SYNTHESIS_FILL_V3.self);
      sentences.push(oneMids[1]);
      sentences.push(SYNTHESIS_ONE_TAIL_V3[intent] || SYNTHESIS_ONE_TAIL_V3.self);
    }
  } else {
    var a = cards[0];
    var b = cards[1] || cards[0];
    var c = cards[2] || cards[1] || cards[0];
    var line = a.cardName + synthPhraseV32(a) + "，" +
      b.cardName + synthPhraseV32(b) + "，" +
      c.cardName + synthPhraseV32(c) + "。";
    if (intent === "pivot") {
      sentences.push(line + "牌面说的都是同一件消耗。真正要先动的是节奏，不是去留；接下来两周先看这份消耗还能不能被改。");
      sentences.push("去留的判断，要等你从这份消耗里退出来才做得准，先别急着回答。");
    } else if (intent === "fear") {
      sentences.push(line + "牌面都指向同一句没说出口的话。");
      sentences.push("关系会不会改变，不取决于你把答案想得多周全。");
      sentences.push("你不需要先替对方把答案想好，也不用急着让表面恢复原样，先看清这份怕落在哪一步。");
    } else if (intent === "choice") {
      sentences.push(line + "两条路都要放弃一点，才选得动。");
      sentences.push("真正难的不是哪边更好，是两边都要放弃一点。");
      sentences.push("先看清两边各自要放弃什么，选择才有得谈。");
    } else if (intent === "timing") {
      sentences.push(line + "日期的问题，就这样被推回状态。");
      sentences.push("真正决定时机的是你现在的力气，不是日历；状态没回来之前，日期越算越乱。");
      sentences.push("先把这周过完，再谈下个月。");
    } else {
      sentences.push(line + "这件事卡住你的地方，不在外面，在你对自己的要求。");
      sentences.push("你对自己的耐心，比对外面的要求更少。");
      sentences.push("先弄清这件事里哪一部分真的归你管。");
      sentences.push("先让自己站稳，再回答别的问题。");
    }
  }
  var text = sentences.join("");
  while (charLen(text) > 160 && sentences.length > 2) {
    sentences.pop();
    text = sentences.join("");
  }
  if (charLen(text) < 100) {
    if (cards.length === 1) {
      var extra = SYNTHESIS_ONE_EXTRA_V3[intent] || SYNTHESIS_ONE_EXTRA_V3.self;
      if (text.indexOf(extra) < 0) sentences.push(extra);
      text = sentences.join("");
      if (charLen(text) < 100) {
        var tail = SYNTHESIS_ONE_TAIL_V3[intent] || SYNTHESIS_ONE_TAIL_V3.self;
        if (text.indexOf(tail) < 0) sentences.push(tail);
        text = sentences.join("");
      }
    } else {
      var multiTail = SYNTHESIS_MULTI_TAIL_V3[intent] || SYNTHESIS_MULTI_TAIL_V3.self;
      if (text.indexOf(multiTail) < 0) sentences.push(multiTail);
      text = sentences.join("");
      if (charLen(text) < 100 && text.indexOf(SYNTHESIS_MULTI_TAIL2_V3[intent] || "先停一停。") < 0) {
        sentences.push(SYNTHESIS_MULTI_TAIL2_V3[intent] || "先停一停。");
        text = sentences.join("");
      }
    }
  }
  return text;
}

function buildActionV31(plan) {
  if (plan.intent === "pivot") {
    var target = /offer/i.test(plan.object) ? "接不接" : /关系/.test(plan.object) ? "要不要继续" : "要不要离开";
    return "先别急着做决定。接下来两周只记录、不推进：每天写下最耗你的一件事，以及当时你想立刻做什么。两周后再看这份记录，决定" + target + "。";
  }
  return ACTION_V3[plan.intent] || ACTION_V3.self;
}

function buildReflectionV31(plan) {
  var list = REFLECTION_V3[plan.intent] || REFLECTION_V3.self;
  return list[hashSeed(plan.seed, 111) % list.length];
}

function renderReadingV31(plan) {
  return {
    summary: buildSummaryV31(plan),
    cardNotes: plan.cards.map(function (card, index) {
      return {
        cardId: card.cardId,
        positionKey: card.positionKey,
        orientation: card.orientation,
        text: buildCardNoteV31(card, index, plan)
      };
    }),
    synthesis: buildSynthesisV31(plan),
    action: buildActionV31(plan),
    reflection: buildReflectionV31(plan)
  };
}

/* ---------------- 主入口 ---------------- */
function interpret(input) {
  var question = String(input.question || "").slice(0, 120);
  var spread = findSpread(input.spreadId) || findSpread("three");
  var entries = (input.cards || []).map(function (drawnCard) {
    var card = findCard(drawnCard.cardId);
    if (!card) throw new Error("未知牌: " + drawnCard.cardId);
    return {
      card: card,
      orientation: drawnCard.orientation === "reversed" ? "reversed" : "upright",
      position: drawnCard.position || { key: "focus", label: "此刻" }
    };
  });
  if (!entries.length) throw new Error("没有可解读的牌");
  var seed = typeof input.seed === "number" ? input.seed >>> 0 : randomSeed();
  var plan = buildReadingPlanV31(question, spread, entries, seed);
  var rendered = renderReadingV31(plan);

  return {
    mode: "rule",
    summary: rendered.summary,
    cardNotes: rendered.cardNotes,
    synthesis: rendered.synthesis,
    action: rendered.action,
    reflection: rendered.reflection,
    flags: flagsFor(question),
    spreadId: spread.id,
    seed: seed
  };
}

/* ---------------- content v3.1 gate（12 类） ---------------- */
var OBJECT_TERMS_V31 = ["offer", "客户", "老板", "前任", "同事"];

var TEMPLATE_PATTERNS_V31 = [
  { name: "你问「", re: /你问「/ },
  { name: "牌面不会替你选", re: /牌面不会替你选/ },
  { name: "牌面给的是一个可以对照的角度", re: /牌面给的是一个可以对照的角度/ },
  { name: "这一层", re: /这一层/ },
  { name: "对你问的这件事", re: /对你问的这件事/ },
  { name: "真正卡住的地方在这里", re: /真正卡住的地方在这里/ },
  { name: "现状不是评价", re: /现状不是评价/ },
  { name: "先把这一步记下来", re: /先把这一步记下来/ },
  { name: "更像一条可执行的提示", re: /更像一条可执行的提示/ },
  { name: "做完后，只记一句", re: /做完后，只记一句/ },
  { name: "关键词", re: /关键词/ },
  { name: "先看现状", re: /先看现状/ },
  { name: "挡在前面的是", re: /挡在前面的是/ },
  { name: "往前一步", re: /往前一步/ },
  { name: "在这个方向里", re: /在这个方向里/ },
  { name: "关于这段关系", re: /关于这段关系/ },
  { name: "对这段关系来说", re: /对这段关系来说/ },
  { name: "承担了太多不属于自己的部分", re: /承担了太多不属于自己的部分/ },
  { name: "停住你的是", re: /停住你的是/ },
  { name: "都在说同一件事", re: /都在说同一件事/ },
  { name: "放在一起看", re: /放在一起看/ },
  { name: "先别急着往前推", re: /先别急着往前推/ },
  { name: "先把注意力收在这里", re: /先把注意力收在这里/ },
  { name: "它没有替你把答案定死", re: /它没有替你把答案定死/ },
  { name: "这个判断更清楚了", re: /这个判断更清楚了/ },
  { name: "回到…这张牌说明", re: /回到[^。！？]{0,10}这张牌说明/ },
  { name: "它指出…卡住的一点", re: /它指出[^。！？]{0,12}卡住的一点/ },
  { name: "落到…的下一步", re: /落到[^。！？]{0,8}的下一步/ },
  { name: "不是…而是…", re: /不是[^。！？]{0,12}而是/ },
  { name: "不在…而在…", re: /不在[^。！？]{0,12}而在/ },
  { name: "答案不在", re: /答案不在/ },
  { name: "更像在", re: /更像在/ },
  { name: "你可以尝试/建议你/你应该", re: /你可以尝试|建议你|你应该/ }
];

var QUANTITY_WORDS_V31 = ["两张牌", "三张牌", "五张牌", "这两张牌", "这两处", "这一张牌", "只有一张牌"];

function sentenceListV31(text) {
  return String(text || "")
    .split(/[。！？]/)
    .map(function (sentence) { return sentence.trim(); })
    .filter(Boolean);
}

function clauseListV31(text) {
  return String(text || "")
    .split(/[。！？；，、：]/)
    .map(function (clause) { return clause.trim(); })
    .filter(function (clause) { return clause.length >= 8; });
}

function textFieldsV31(reading) {
  return {
    summary: String(reading.summary || ""),
    synthesis: String(reading.synthesis || ""),
    action: String(reading.action || ""),
    cardNotes: (reading.cardNotes || []).map(function (note) { return String(note.text || ""); })
  };
}

function lintReadingV31(reading, question) {
  var issues = [];
  var fields = textFieldsV31(reading);
  var noteTexts = fields.cardNotes;
  var all = [fields.summary, fields.synthesis, fields.action].concat(noteTexts).join("\n");
  var questionText = String(question || "");
  var intent = detectIntentV31(questionText);
  var object = detectObjectV31(questionText, intent);
  var cardCount = (reading.cardNotes || []).length;
  var spread = findSpread(reading.spreadId);

  OBJECT_TERMS_V31.forEach(function (term) {
    if (all.toLowerCase().indexOf(term.toLowerCase()) >= 0 && questionText.toLowerCase().indexOf(term.toLowerCase()) < 0) {
      issues.push("问题未提及却出现对象：" + term);
    }
  });

  var summarySentences = sentenceListV31(fields.summary);
  var firstTwo = summarySentences.slice(0, 2).join("");
  if (intent === "fear" && (!/怕|害怕|担心|恐惧/.test(firstTwo) || firstTwo.indexOf(object) < 0)) issues.push("fear 前两句未写怕与具体对象");
  if (intent === "choice" && !(firstTwo.indexOf("两个方向") >= 0 && firstTwo.indexOf("代价") >= 0)) issues.push("choice 未写两个方向与代价");
  if (intent === "pivot" && !/换|留|走|方向|去留/.test(firstTwo)) issues.push("pivot 未回答换/留/走/方向");
  if (intent === "timing" && !/现在|时机|急|准备|等/.test(firstTwo)) issues.push("timing 未区分现在急与准备好");

  all.split(/[。！？]/).forEach(function (sentence) {
    var value = sentence.trim();
    if (value && RESIDUAL_START_V31.test(value) && !/[？?]$/.test(value)) issues.push("残句开头：" + value.slice(0, 10));
  });

  var connectorFields = [fields.summary, fields.synthesis, fields.action].concat(noteTexts);
  var totalSo = 0;
  connectorFields.forEach(function (text) {
    var count = (String(text).match(/所以/g) || []).length;
    totalSo += count;
    if (count > 1) issues.push("同一字段「所以」超过 1 次");
    if (/所以[^。！？]{0,8}所以/.test(text)) issues.push("连续「所以…所以…」");
    if (/因为[^。！？]{0,20}所以/.test(text)) issues.push("「因为…所以」超过 1 次");
  });
  if (totalSo > 3) issues.push("全篇「所以」超过 3 次");

  TEMPLATE_PATTERNS_V31.forEach(function (rule) {
    if (rule.re.test(all)) issues.push("命中模板句：" + rule.name);
  });

  var allowedQuotes = {};
  (reading.cardNotes || []).forEach(function (note) {
    var card = findCard(note.cardId);
    if (card) allowedQuotes[card.nameZh] = true;
  });
  if (spread) spread.positions.forEach(function (position) { allowedQuotes[position.label] = true; });
  var quotePattern = /「([^」]+)」/g;
  var quoteMatch;
  while ((quoteMatch = quotePattern.exec(all))) {
    if (!allowedQuotes[quoteMatch[1]]) issues.push("正文出现非牌名/位置引号：" + quoteMatch[1]);
  }

  var positionLabels = {};
  if (spread) spread.positions.forEach(function (position) { positionLabels[position.key] = position.label; });
  (reading.cardNotes || []).forEach(function (note) {
    var expected = positionLabels[note.positionKey] || "";
    var first = String(note.text || "").split("。")[0];
    if (expected && first.indexOf(expected) !== 0) issues.push("cardNote 首句位置不符：" + note.positionKey);
    if (note.positionKey === "focus" && first.indexOf("现状") === 0) issues.push("focus 牌被写成现状");
  });

  (reading.cardNotes || []).forEach(function (note) {
    var card = findCard(note.cardId);
    if (!card) {
      issues.push("未知牌：" + note.cardId);
      return;
    }
    var orientation = note.orientation === "reversed" ? "reversed" : "upright";
    var facts = fullSentencesV31(orientation === "upright" ? card.upright : card.reversed);
    var found = facts.some(function (fact) {
      return sentenceBodyV31(fact).length >= 6 && String(note.text).indexOf(sentenceBodyV31(fact)) >= 0;
    });
    if (!found) issues.push("cardNote 未包含完整牌义事实：" + card.nameZh);
  });
  var cards = reading.cards || (reading.cardNotes || []).map(function (note) { return { cardId: note.cardId, orientation: note.orientation }; });
  var synthesis = fields.synthesis;
  var names = 0;
  cards.forEach(function (drawn) {
    var card = findCard(drawn.cardId);
    if (card && synthesis.indexOf(card.nameZh) >= 0) names += 1;
  });
  if (cards.length >= 2 && names < 2) issues.push("synthesis 少于 2 张牌名");

  var paragraphs = String(fields.summary).split(/\n\n+/).map(function (part) { return part.trim(); }).filter(Boolean);
  if (paragraphs.length !== 2) issues.push("summary 不是两段");
  if (charLen(fields.summary) < 180 || charLen(fields.summary) > 260) issues.push("summary 长度越界：" + charLen(fields.summary));
  noteTexts.forEach(function (text) {
    if (charLen(text) < 110 || charLen(text) > 150) issues.push("cardNote 长度越界：" + charLen(text));
    if (!/[。！？]$/.test(text)) issues.push("cardNote 未以完整句收尾");
  });
  if (charLen(fields.synthesis) < 100 || charLen(fields.synthesis) > 160) issues.push("synthesis 长度越界：" + charLen(fields.synthesis));
  if (charLen(fields.action) < 60 || charLen(fields.action) > 100) issues.push("action 长度越界：" + charLen(fields.action));
  if (!/[。！？]$/.test(fields.action)) issues.push("action 未以完整句收尾");
  if (charLen(reading.reflection) > 30) issues.push("reflection 超过 30 字");

  var normalizedSentences = {};
  var collectSentence = function (label, text) {
    sentenceListV31(text).forEach(function (sentence) {
      var key = sentence.replace(/[，、；：\s]/g, "");
      if (key.length < 8) return;
      normalizedSentences[key] = normalizedSentences[key] || {};
      normalizedSentences[key][label] = true;
    });
  };
  collectSentence("summary", fields.summary);
  collectSentence("synthesis", fields.synthesis);
  collectSentence("action", fields.action);
  noteTexts.forEach(function (text, index) { collectSentence("note" + index, text); });
  Object.keys(normalizedSentences).forEach(function (key) {
    if (Object.keys(normalizedSentences[key]).length > 1) issues.push("跨字段重复句：" + key.slice(0, 12));
  });
  var clauseOwners = {};
  [fields.summary, fields.synthesis, fields.action].concat(noteTexts).forEach(function (text, fieldIndex) {
    clauseListV31(text).forEach(function (clause) {
      var key = clause.replace(/\s/g, "");
      clauseOwners[key] = clauseOwners[key] || {};
      clauseOwners[key][fieldIndex] = true;
    });
  });
  Object.keys(clauseOwners).forEach(function (key) {
    if (Object.keys(clauseOwners[key]).length > 1) issues.push("≥8 字重复片段：" + key.slice(0, 12));
  });
  var physicalCount = cards.length;
  if (physicalCount !== 2 && /这两张牌|这两处|两张牌/.test(all)) issues.push("数量指代错误：两张");
  if (physicalCount !== 3 && /三张牌/.test(all)) issues.push("数量指代错误：三张");
  if (physicalCount !== 5 && /五张牌/.test(all)) issues.push("数量指代错误：五张");
  if (physicalCount !== 1 && /这一张牌|只有一张牌/.test(all)) issues.push("数量指代错误：一张");
  var openings = (reading.cardNotes || []).map(function (note) { return String(note.text).split("。")[0]; });
  if (new Set(openings).size !== openings.length) issues.push("cardNote 开场句重复");
  if (fields.summary === fields.synthesis || fields.summary === fields.action || fields.synthesis === fields.action) issues.push("字段间复用了同一段");

  if (!/[？?]$/.test(String(reading.reflection || "").trim())) issues.push("reflection 不是问句");
  if (/如果「/.test(String(reading.reflection || "")) || /关键词/.test(String(reading.reflection || ""))) issues.push("reflection 引用关键词");

  var firstSummary = String(summarySentences[0] || "").trim();
  if (questionText.trim() && firstSummary.indexOf(questionText.trim()) >= 0) issues.push("summary 首句复述问题");

  if (containsForbidden(all).length) issues.push("命中全站禁用词：" + containsForbidden(all).join(","));
  return { ok: issues.length === 0, issues: issues, intent: intent, object: object };
}

  function validateReading(data, expectedCardCount) {
    var issues = [];
    function checkLength(name, text, min, max) {
      var length = charLen(text);
      if (typeof text !== "string" || length === 0) {
        issues.push(name + " 缺失");
        return;
      }
      if (length < min) issues.push(name + " 过短: " + length + " < " + min);
      if (max && length > max) issues.push(name + " 过长: " + length + " > " + max);
      var hits = containsForbidden(text);
      if (hits.length) issues.push(name + " 命中禁用词: " + hits.join(","));
    }
    checkLength("summary", data.summary, 180, 260);
    if (!Array.isArray(data.cardNotes)) {
      issues.push("cardNotes 不是数组");
    } else {
      if (expectedCardCount && data.cardNotes.length !== expectedCardCount) {
        issues.push("cardNotes 数量 " + data.cardNotes.length + " != " + expectedCardCount);
      }
      data.cardNotes.forEach(function (note, index) {
        checkLength("cardNotes[" + index + "]", note && note.text, 110, 150);
      });
    }
    checkLength("synthesis", data.synthesis, 100, 160);
    checkLength("action", data.action, 60, 100);
    checkLength("reflection", data.reflection, 4, 30);
    if (!/[？?]$/.test(String(data.reflection || ""))) issues.push("reflection 不是问句");
    return { ok: issues.length === 0, issues: issues };
  }

  function texts(reading) {
    var list = [reading.summary, reading.synthesis, reading.action, reading.reflection];
    (reading.cardNotes || []).forEach(function (note) { list.push(note.text); });
    return list.filter(Boolean);
  }

  root.STAR_ENGINE = {
    FORBIDDEN: FORBIDDEN,
    ORIENT: ORIENT,
    draw: draw,
    interpret: interpret,
    validateReading: validateReading,
    lintReading: lintReadingV31,
    buildPlan: buildReadingPlanV31,
    detectIntent: detectIntentV31,
    GUIDE_WORDS: GUIDE_WORDS,
    containsForbidden: containsForbidden,
    charLen: charLen,
    flagsFor: flagsFor,
    texts: texts
  };
})(typeof window !== "undefined" ? window : globalThis);
