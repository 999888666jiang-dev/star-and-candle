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

  var TOPICS = {
    relationship: {
      context: "这段关系",
      overall: "它更关心的是你在这段关系里被放在什么位置，而不是对方会不会回头",
      so: "先照顾好自己的需要，再决定要不要继续靠近",
      actions: [
        "给这段关系里最让你在意的那个人发一条不指责的消息，只说你的感受，不要求对方立刻回应；发完把手机放下，给自己留一点空间，等对方回不回都不再追加。",
        "找一个安静的十分钟，把「我需要的」和「我能给的」各写三条；写完先不评价，只看看两边是不是失衡，然后把失衡的那一条圈出来，下次见面时只谈这一条。",
        "这周约一次面对面或通话，先听完对方说完，再说你的感受；如果当下说不出口，就写下来发过去，并约定一个下次再谈的时间，不急着一次谈完。"
      ],
      reflections: ["在这段关系里，你真正想要被看见的是什么？", "如果不用讨好谁，你会怎么表达？", "你最怕失去的，是这个人，还是被爱的感觉？"]
    },
    career: {
      context: "工作这件事",
      overall: "它更关心的是你还能不能在这份工作里长出东西，而不是一个职级数字",
      so: "先把选择拆小，看看哪一部分可以先动",
      actions: [
        "今天花二十分钟，把这份工作里让你耗竭的部分和还能给你养分的部分各写三条；写完先不下结论，只圈出最想先改的那一条，明天找机会和直属上级确认它能不能动。",
        "找一位你信任的同事或前辈，约一次二十分钟的聊天，只问「你当时是怎么判断的」；听完再对照自己的处境，写下一条你愿意试的做法，不急着照搬。",
        "把这周最想推掉的一件事写下来，先试着沟通一次边界，说清楚你能承担多少、哪些需要交回；哪怕只争取到一点空间，也算有效，不用一次谈完。"
      ],
      reflections: ["如果钱暂时不是问题，你还会继续现在这条路吗？", "这份工作里，你最不想放弃的是什么？", "你在等一个机会，还是在等一个离开的理由？"]
    },
    choice: {
      context: "这个选择",
      overall: "它更关心的是你真正在意什么，而不是哪个选项看起来更安全",
      so: "先写下你最怕失去的那一样，再做排序",
      actions: [
        "拿一张纸，把两个选项各自「最好的结果」和「最坏的结果」写下来；然后圈出你能接受的那一格，先从这一格倒推下一步，明天只执行最小的一步。",
        "给自己设一个决定期限，在期限前只收集信息、不做决定；到点就凭当下最真实的感觉选一个，再为它准备一个可退的台阶，写清楚什么情况下可以回头。",
        "找一个没在场的信任的人，把两个选项各说一遍，注意你在说哪一个时更放松；说完请对方只复述你听到的内容，不评价，你再记下身体最直接的反应。"
      ],
      reflections: ["如果没有人会评价你，你更想选哪一个？", "你怕的是选错，还是错过？", "一年后的你，会希望现在的你怎么做？"]
    },
    self: {
      context: "你对自己的期待",
      overall: "它更关心的是你如何对待自己，而不是你够不够好",
      so: "先允许自己慢一点，再谈改变",
      actions: [
        "今晚睡前写三行：今天做到的一件小事、一个没做到但不责怪自己的地方、明天想留给自己的一点时间；写完就合上本子，不追加新的待办。",
        "选一件拖了很久的小事，只做五分钟，做完就停，不在心里追加任务；如果五分钟太多，就做一分钟，并在日历上给自己记一个「已经做过」的勾。",
        "这周给自己留一个不被打扰的晚上，不做「有用」的事，只做让你放松的事；提前告诉身边的人这段时间不处理事情，把手机放到另一个房间。"
      ],
      reflections: ["你对自己说话的方式，会这样对朋友说吗？", "如果允许自己休息，你最想做什么？", "你现在最需要的是改变，还是被理解？"]
    },
    other: {
      context: "这件事",
      overall: "它更关心的是你此刻的处境，而不是一个确定的结果",
      so: "先把问题看清楚一点，再决定下一步",
      actions: [
        "今天花十分钟，把这件事里「我能控制的」和「我控制不了的」分成两列写下来；然后只圈出「能控制的」里最小的一项，明天先做这一项，做完就停。",
        "找一个愿意听的人，把这件事从头讲一遍，不要求对方给建议，只要求听完；讲完问自己哪一句说出来最轻松，把那一句记下来，之后再围绕它想一步。",
        "给这件事设一个小的、可以在一周内验证的动作，先试，再调整；把它写成一句话贴在看得见的地方，并约好一周后只看结果、不评判自己。"
      ],
      reflections: ["这件事里，你真正能做的是什么？", "如果先不管结果，你现在最想做什么？", "你希望三个月后的自己怎么回忆这一刻？"]
    }
  };

  /* 去模板（第一轮）：summary 开头 / synthesis 结尾各 3 个按话题轮换的变体；
     不再使用旧版的通用桥接与收尾模板。 */
  var SUMMARY_OPENINGS = {
    relationship: [
      "这组牌没有替对方说话，它更像在照出你在这段关系里的位置。",
      "先不看对方怎么想，这组牌把注意力放回你身上。",
      "这段关系里反复出现的拉扯，牌面先替你摆出来。"
    ],
    career: [
      "这组牌不判断这份工作值不值得，它先照出你现在的处境。",
      "先不谈去留，这组牌想让你看清自己正站在哪里。",
      "工作里的消耗和养分，牌面已经摊开了一半。"
    ],
    choice: [
      "这组牌不替你在两个选项里挑一个，它先让你看清自己在意什么。",
      "先不比较哪条路更安全，这组牌把问题放回你身上。",
      "这个选择背后的取舍，牌面给了一个可以对照的结构。"
    ],
    self: [
      "这组牌不评价你够不够好，它更关心你此刻怎么对待自己。",
      "先放下应该，这组牌照出你和自己相处的方式。",
      "你对自己的期待，牌面先替你摆出来。"
    ],
    other: [
      "这组牌不替你预测结果，它更像在描述你此刻的处境。",
      "先不急着要答案，这组牌把注意力放回你身上。",
      "这件事里你正在经历的部分，牌面先替你标了出来。"
    ]
  };

  var SYNTHESIS_ENDINGS = {
    relationship: [
      "所以这段关系里，先照顾好自己的需要，再决定要不要继续靠近。",
      "所以牌面没有给答案，它只让你看见自己愿意为这段关系承担多少。",
      "所以先别急着挽回或离开，先看看你在这段关系里有没有被放在该在的位置。"
    ],
    career: [
      "所以这份工作值不值得，先回到你还能不能在这里长出东西。",
      "所以先别急着给去留下结论，把最耗你的那部分找出来，再看它能不能被改。",
      "所以真正要判断的，是你愿意用现在的状态再换多久。"
    ],
    choice: [
      "所以两个选项没有绝对安全的一边，先看清你更愿意承担哪一种代价。",
      "所以答案不在选项里，而在你排完序之后还愿意坚持的那一项。",
      "所以先写下最怕失去的那样，再看两个方向各自要你放弃什么。"
    ],
    self: [
      "所以先别急着改变自己，看看你此刻最需要被怎样对待。",
      "所以对自己诚实一点，比立刻变成更好的人更要紧。",
      "所以先允许自己停在原地一会儿，再决定往哪里走。"
    ],
    other: [
      "所以这件事先不用急着收尾，把你能控制的部分拿回来。",
      "所以牌面只提供一个角度，真正要面对的那一层还在你手上。",
      "所以先看清此刻的处境，再谈下一步怎么走。"
    ]
  };

  var SUMMARY_TAILS = {
    relationship: ["感受先浮上来，判断可以晚一点。", "关系里的位置，比对方的态度更值得先看清。", "先看你在靠近谁、又在躲开什么。"],
    career: ["先看哪一部分在消耗你，哪一部分还在给你东西。", "去留之外，也要看这份工作还允许你成为什么样的人。", "把最想守住的底线先找出来。"],
    choice: ["先分清你怕的是选错，还是错过。", "两个方向各自要你放下什么，值得写下来。", "把最在意的那一项排在最前面。"],
    self: ["你对自己的耐心，也是一种可以练习的能力。", "先承认此刻的状态，再谈改变。", "对自己说话的方式，可以比平时松一点。"],
    other: ["先把能控制的部分收回来。", "问题看清楚一点，下一步就不会太挤。", "此刻的处境，也值得被认真看一眼。"]
  };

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

  function topicFor(topicId) {
    return TOPICS[topicId] || TOPICS.other;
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

  /* ---------------- 文案片段 ---------------- */

  function cardListSentence(entries) {
    var parts = entries.map(function (entry) {
      return entry.position.label + "是" + entry.card.nameZh + "（" + ORIENT[entry.orientation] + "）";
    });
    return "你抽到的是：" + parts.join("，") + "。";
  }

  function keywordSentence(entries, topic) {
    var keywords = entries.slice(0, 3).map(function (entry) {
      return entry.card.keywords[0];
    });
    var prefix;
    if (keywords.length === 1) prefix = "牌面里的「" + keywords[0] + "」很突出，";
    else prefix = "把「" + keywords.join("」「") + "」放在一起看，";
    return prefix + topic.overall + "。";
  }

  function topicLine(topic) {
    return "放在" + topic.context + "里，它更像在提醒你：" + topic.so + "。";
  }

  function buildSummary(entries, topic, topicId, seed) {
    var openers = SUMMARY_OPENINGS[topicId] || SUMMARY_OPENINGS.other;
    var opening = pick(openers, seed, 31);
    var parts = [opening, cardListSentence(entries), keywordSentence(entries, topic)];
    if (entries.length >= 2) {
      parts.push(topicLine(topic));
    } else {
      parts.push("只有一张牌时，它不会被拿去和别的牌对照，反而更容易显出你此刻最在意的那一层。");
      parts.push(topicLine(topic));
    }
    var text = parts.join("");
    if (charLen(text) < 150) {
      var tails = SUMMARY_TAILS[topicId] || SUMMARY_TAILS.other;
      for (var index = 0; index < tails.length && charLen(text) < 150; index += 1) {
        if (text.indexOf(tails[index]) < 0) text += tails[index];
      }
    }
    if (charLen(text) > 250) {
      /* 超长时按整句回退，不做字符硬截断 */
      var trimmed = parts.join("");
      if (charLen(trimmed) > 250) trimmed = parts.slice(0, parts.length - 1).join("");
      text = trimmed;
    }
    return text;
  }

  /* 牌面引导词按位置轮换：同一份解读里的三张牌不得用同一个引导词 */
  var TAIL_GUIDES = {
    focus: "牌面里，",
    situation: "画面上，",
    obstacle: "牌里，",
    guidance: "图中，",
    root: "画面深处，",
    advice: "这张牌里，",
    outcome: "图上，"
  };

  function cardDetailTails(card, guide) {
    var prefix = guide || TAIL_GUIDES.focus;
    var tails = [];
    var imagery = String(card.imagery || "");
    if (imagery) tails.push(prefix + imagery);
    var clauses = imagery
      .split(/[；。]/)
      .map(function (clause) { return clause.trim(); })
      .filter(Boolean);
    clauses.forEach(function (clause) {
      var tail = prefix + clause + "。";
      if (tails.indexOf(tail) < 0) tails.push(tail);
    });
    var keywords = (card.keywords || []).slice(0, 3);
    if (keywords.length) tails.push(prefix + "关键词是「" + keywords.join("」「") + "」。");
    if (keywords.length >= 2) tails.push(prefix + "「" + keywords[0] + "」「" + keywords[1] + "」是这张牌最直接的落点。");
    return tails;
  }

  function buildCardNote(entry, used) {
    var card = entry.card;
    var meaning = entry.orientation === "upright" ? card.upright : card.reversed;
    var head = "「" + entry.position.label + "」位置上是" + card.nameZh + "（" + ORIENT[entry.orientation] + "）。";
    var base = head + meaning;
    var tails = cardDetailTails(card, TAIL_GUIDES[entry.position.key] || TAIL_GUIDES.focus);
    var chosen = null;
    var index;
    /* 优先选能落在 80–120 且本次解读未用过的牌面细节，不写通用收尾句 */
    for (index = 0; index < tails.length; index += 1) {
      var candidate = tails[index];
      var length = charLen(base + candidate);
      if (length >= 80 && length <= 120 && !used[candidate]) {
        chosen = candidate;
        break;
      }
    }
    if (!chosen) {
      for (index = 0; index < tails.length; index += 1) {
        if (!used[tails[index]] && charLen(base + tails[index]) <= 120) {
          chosen = tails[index];
          break;
        }
      }
    }
    if (!chosen) {
      for (index = 0; index < tails.length; index += 1) {
        if (charLen(base + tails[index]) <= 120) {
          chosen = tails[index];
          break;
        }
      }
    }
    if (chosen) used[chosen] = true;
    return base + (chosen || "");
  }

  function relationPhrase(entries) {
    var first = entries[0];
    var second = entries[1];
    var sameOrientation = first && second && first.orientation === second.orientation;
    if (sameOrientation) {
      return first.orientation === "upright"
        ? "它们朝同一个方向用力，说明这件事里有一股可以借的劲"
        : "它们都在往内收，说明现在更适合消化和调整，而不是硬推";
    }
    return "一张向外、一张向内，说明这件事里同时有想推进和想退一步的部分";
  }

  function patternPhrase(entries) {
    var upright = entries.filter(function (entry) { return entry.orientation === "upright"; }).length;
    if (upright === entries.length) return "几股力量都朝外，事情处在一个可以往前推的位置";
    if (upright === 0) return "几股力量都往内收，现在更像是消化和调整的阶段";
    return "有的向外、有的向内，事情还在两种力量之间找平衡";
  }

  function buildSynthesis(entries, topic, topicId, seed) {
    var endings = SYNTHESIS_ENDINGS[topicId] || SYNTHESIS_ENDINGS.other;
    var ending = pick(endings, seed, 41);
    if (entries.length === 1) {
      var single = entries[0];
      return (
        "只有一张牌时，没有别的牌可以和它互相解释，所以它更像一个聚焦的提醒。" +
        "「" + single.position.label + "」把注意力收在「" + single.card.keywords[0] + "」这一层，" +
        "提醒你先看见自己此刻的状态，而不是马上给事情下判断。" +
        "它不替你决定，只把这一层摆到你面前。" +
        ending
      );
    }
    var parts = [];
    parts.push("这几张牌放在一起，" + patternPhrase(entries) + "。");
    parts.push(
      "「" + entries[0].position.label + "」的「" + entries[0].card.keywords[0] + "」和「" +
        entries[1].position.label + "」的「" + entries[1].card.keywords[0] + "」放在一起看：" +
        relationPhrase(entries) + "。"
    );
    if (entries.length >= 3) {
      parts.push(
        "「" + entries[2].position.label + "」的「" + entries[2].card.keywords[0] + "」则提醒你：" + topic.so + "。"
      );
    } else {
      parts.push(
        "「" + entries[1].position.label + "」的「" + entries[1].card.keywords[0] + "」也在提醒你：" + topic.so + "。"
      );
    }
    parts.push(ending);
    return parts.join("");
  }

  function buildAction(topic, seed) {
    return pick(topic.actions, seed, 11);
  }

  function buildReflection(topic, seed) {
    return pick(topic.reflections, seed, 21);
  }

  function flagsFor(question) {
    var text = String(question || "");
    return {
      crisis: SENSITIVE.crisis.test(text),
      professional: SENSITIVE.medical.test(text) || SENSITIVE.legal.test(text) || SENSITIVE.investment.test(text)
    };
  }

  /* ---------------- 主入口 ---------------- */
  function interpret(input) {
    var question = String(input.question || "").slice(0, 120);
    var topicId = input.topic || "other";
    var topic = topicFor(topicId);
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

    var summary = buildSummary(entries, topic, topicId, seed);
    var usedLines = {};
    var cardNotes = entries.map(function (entry) {
      var text = buildCardNote(entry, usedLines);
      return { cardId: entry.card.id, positionKey: entry.position.key, text: text };
    });
    var synthesis = buildSynthesis(entries, topic, topicId, seed);
    var action = buildAction(topic, seed);
    var reflection = buildReflection(topic, seed);

    return {
      mode: "rule",
      summary: summary,
      cardNotes: cardNotes,
      synthesis: synthesis,
      action: action,
      reflection: reflection,
      flags: flagsFor(question),
      spreadId: spread.id,
      seed: seed
    };
  }

  /* ---------------- 校验（引擎自检 / AI 结果校验共用规则） ---------------- */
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
    checkLength("summary", data.summary, 150, 250);
    if (!Array.isArray(data.cardNotes)) {
      issues.push("cardNotes 不是数组");
    } else {
      if (expectedCardCount && data.cardNotes.length !== expectedCardCount) {
        issues.push("cardNotes 数量 " + data.cardNotes.length + " != " + expectedCardCount);
      }
      data.cardNotes.forEach(function (note, index) {
        checkLength("cardNotes[" + index + "]", note && note.text, 80, 120);
      });
    }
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
    containsForbidden: containsForbidden,
    charLen: charLen,
    flagsFor: flagsFor,
    texts: texts
  };
})(typeof window !== "undefined" ? window : globalThis);
