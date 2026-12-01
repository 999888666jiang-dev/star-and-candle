/* 星烛 · 解读内容 v5（最小自然结构）
 *
 * 目的：不再用“先看现状 / 这一处 / 第一层 / 换一条路也只是换表面”等脚手架。
 * 做法：直接使用 cards.js 的完整牌义事实 + 关键词/画面，按位置拼成可读段落；
 *       summary 两段、每句有牌面锚点；action/reflection 由 intent 与问题对象收束。
 *
 * 本文件在 engine.js 之后加载，只覆盖 STAR_ENGINE.interpret；
 * 不引入第三方依赖，不联网，不使用 AI。
 */
(function (root) {
  "use strict";

  var ENGINE = root.STAR_ENGINE;
  var CARDS = root.TAROT_CARDS || [];
  var SPREADS = root.TAROT_SPREADS || [];
  var LENSES = root.TAROT_LENSES || {};
  var ORIENT = { upright: "正位", reversed: "逆位" };

  var LABELS = {
    situation: "现状",
    obstacle: "阻碍",
    guidance: "指引",
    root: "深层原因",
    advice: "建议",
    outcome: "可能结果",
    focus: "此刻最需要看见的"
  };

  var POSITION_BRIDGE = {
    situation: "它把{k1}推到前面。",
    obstacle: "{k1}在这里卡住。",
    guidance: "下一步是先动{k1}。",
    root: "根子在{k1}。",
    advice: "先围绕{k1}做一小步。",
    outcome: "结果会落在{k1}。",
    focus: "先看{k1}。"
  };

  function cardById(id) {
    for (var i = 0; i < CARDS.length; i += 1) if (CARDS[i].id === id) return CARDS[i];
    return null;
  }

  function spreadById(id) {
    for (var i = 0; i < SPREADS.length; i += 1) if (SPREADS[i].id === id) return SPREADS[i];
    return null;
  }

  function charLen(text) {
    return Array.from(String(text || "")).length;
  }

  function pick(list, seed, salt) {
    if (!list.length) return "";
    var value = 0;
    var text = String(seed || 0) + ":" + String(salt || 0);
    for (var i = 0; i < text.length; i += 1) value = (value * 31 + text.charCodeAt(i)) >>> 0;
    return list[value % list.length];
  }

  function detectIntent(question) {
    var text = String(question || "");
    if (/害怕|怕|担心|恐惧|不安/.test(text)) return "fear";
    if (/选哪|二选一|两个方向|该选|选项|哪条路/.test(text)) return "choice";
    if (/什么时候|何时|时机|等多久|来得及/.test(text)) return "timing";
    if (/该不该|换方向|辞职|去留|离开|留下|要不要接|换工作|要不要换/.test(text)) return "pivot";
    return "self";
  }

  function detectObject(question) {
    var text = String(question || "");
    if (/offer/i.test(text)) return "这个 offer";
    if (/客户/.test(text)) return "这个客户";
    if (/老板|上级|领导/.test(text)) return "这份工作";
    if (/前任/.test(text)) return "这段关系";
    if (/同事/.test(text)) return "同事这件事";
    if (/关系|感情|伴侣|对方/.test(text)) return "这段关系";
    if (/搬家|城市/.test(text)) return "搬家这件事";
    if (/两个方向|选哪|二选一|哪条路|该选/.test(text)) return "这两个方向";
    if (/换个方向|换方向|辞职|离开|留下|去留|换工作/.test(text)) return "这个方向";
    if (/工作|职业/.test(text)) return "这份工作";
    if (/选择/.test(text)) return "这个选择";
    return "这件事";
  }

  function keywords(card) {
    return (card.keywords || []).filter(Boolean);
  }

  function fact(card, orientation) {
    return String((orientation === "reversed" ? card.reversed : card.upright) || "").trim();
  }

  function bridge(card, positionKey, object) {
    var ks = keywords(card);
    var k1 = ks[0] || card.nameZh;
    var k2 = ks[1] || ks[0] || card.nameZh;
    var template = POSITION_BRIDGE[positionKey] || POSITION_BRIDGE.focus;
    return template.replace("{k1}", k1).replace("{k2}", k2).replace("{k3}", ks[2] || k1);  }

  function summaryFirst(intent) {
    return pick({
      pivot: [
        "真正要先判断的是这件事还有没有被调整的余地。",
        "先别急着用去留给这件事下结论。",
        "这次不是马上做决定，而是先看清哪一层还能动。"
      ],
      fear: [
        "真正让你停住的，是那个一直没被说清楚的怕。",
        "这份怕不是凭空的，它在替你保护某样东西。",
        "先把怕说清楚，再谈下一步。"
      ],
      choice: [
        "两个方向都成立，区别在于你愿意承担哪一种代价。",
        "先比较代价，再比较喜欢。",
        "这次的关键不是选对，而是先接受会失去一点。"
      ],
      timing: [
        "先看状态，再看日期；状态没回来，日期不会给出答案。",
        "急不等于准备好了，先分清这两件事。",
        "时机不是日历上的某一天，是你有没有力气动。"
      ],
      self: [
        "先把问题定义清楚，再谈怎么解决。",
        "这件事里，你能控制的部分比你以为的少。",
        "先处理你此刻最真实的反应，再处理外面的问题。"
      ]
    }[intent] || ["先把这件事看清楚，再谈下一步。"], 20261201, intent);
  }

  function judgment(intent, object, salt) {
    var seed = 20261202 + (salt || 0);
    return pick({
      pivot: [
        "先别急着给" + object + "下结论；先把能调的那一层调回来，再决定走不走。",
        "这次真正要动的是节奏和边界，不是立刻换掉" + object + "。",
        "先确认" + object + "还有没有调整空间；如果没有，再谈离开。"
      ],
      fear: [
        "你怕的那一层已经浮出来了；先说清楚它，再决定关系怎么走。",
        "真正要冒的险不是对方怎么回应，而是你愿不愿意把那句真话说出来。",
        "怕不会因为回避变小；先承认它，再看对方怎么接。"
      ],
      choice: [
        "两个方向都有代价；先看哪一边你更愿意承担。",
        "先排除那个一想起就耗尽的选项，剩下的答案会窄很多。",
        "选哪边都要放弃一点；先接受这一点，再决定。"
      ],
      timing: [
        "先恢复能判断的状态，再决定要不要现在动。",
        "日期可以往后放，状态不能一直拖。",
        "先看这一周过得怎么样，再谈下个月要不要动。"
      ],
      self: [
        "先处理你能控制的那一块；其余的，不必一次想完。",
        "把注意力收回自己，不等于把问题推开。",
        "先让自己站稳，再回答别的问题。"
      ]
    }[intent] || ["先看清楚，再决定。"], seed, object);
  }

  function core(card, orientation) {
    var text = fact(card, orientation);
    var first = text.split("。")[0].trim();
    return first ? first + "。" : text;
  }

  function conditionFor(intent, object) {
    return {
      pivot: "先看清是方向不对还是节奏太累；如果只是节奏，先调边界和休息，再谈离开。",
      fear: "先把那句真话说清楚，再看对方的反应；对方的反应会告诉你这段关系还能不能继续。",
      choice: "先把两边要放弃的东西写下来，再选那个你更愿意承担的。",
      timing: "先给自己两周恢复，再回来看同一个问题。",
      self: "先处理你能控制的那一块，其他的不必一次想完。"
    }[intent] || "先看清楚，再决定下一步。";
  }

  function corePhrase(card, orientation) {
    var text = fact(card, orientation);
    var first = text.split(/[，。]/)[0].trim();
    return first || text.slice(0, 12);
  }

  function lensFor(entry, positionKey, object) {
    var row = LENSES[entry.cardId + "|" + entry.orientation];
    if (!row) return "";
    var key = positionKey;
    if (key === "focus") key = "situation";
    else if (key === "root") key = "obstacle";
    else if (key === "advice" || key === "outcome") key = "guidance";
    var text = row[key] || "";
    if (!text) return "";
    text = text.replace(/在这个([^，。]{1,12})里/g, "面对$1").replace(/关于(.{1,12})/g, "面对$1");
    if (text.indexOf("{object}") >= 0) return text.replace(/\{object\}/g, object);
    return "面对" + object + "，" + text;
  }

  function summaryFor(question, object, intent, entries) {
    var p1 = "你问的是" + object + "。";
    if (intent === "fear") p1 = "你怕的是" + object + "里那个最坏的结果真的发生。";
    else if (intent === "choice") p1 = "两个方向都各有代价：一边可能是错过，一边可能是白走一段。";
    else if (intent === "timing") p1 = "现在要不要动，先看你是急了，还是准备好了。";
    else if (intent === "self") p1 = "你问的是" + object + "，先看你能控制的那一块。";
    else if (intent === "pivot") p1 = "你问的是" + object + "，先看留还是走。";
    var p2 = "";
    if (entries.length === 1) {
      var only = entries[0];
      p1 += lensFor(only, only.positionKey, object) || (only.label + "是" + only.card.nameZh + ORIENT[only.orientation] + "：" + core(only.card, only.orientation));
      p1 += "画面里，" + only.card.imagery;
      p2 += "这张牌把" + object + "的焦点收在" + keywords(only.card).slice(0, 2).join("和") + "上。";
      p2 += judgment(intent, object, 1);
      p2 += conditionFor(intent, object);
    } else {
      for (var i = 0; i < Math.min(2, entries.length); i += 1) {
        var e = entries[i];
        p1 += lensFor(e, e.positionKey, object) || (e.label + "是" + e.card.nameZh + ORIENT[e.orientation] + "：" + core(e.card, e.orientation));
      }
      var guide = entries[2] || entries[entries.length - 1];
      p2 += lensFor(guide, guide.positionKey, object) || (guide.label + "是" + guide.card.nameZh + ORIENT[guide.orientation] + "：" + core(guide.card, guide.orientation));
      p2 += judgment(intent, object, 1);
      p2 += conditionFor(intent, object);
    }
    var result = p1 + "\n\n" + p2;
    if (charLen(result.replace(/\s/g, "")) < 180) result += "先按" + object + "观察两周，再决定下一步怎么走。";
    if (charLen(result.replace(/\s/g, "")) < 180) result += "不用急着定论，先看这两周里的反应，慢慢来。";
    return result;
  }

  var GUIDE_WORD = {
    situation: "画面里，",
    obstacle: "牌里，",
    guidance: "图中，",
    root: "画面深处，",
    advice: "这张牌里，",
    outcome: "图上，",
    focus: "牌面上，"
  };
  var PAD_WORD = {
    situation: "先看清它在你这里的样子。",
    obstacle: "先承认它卡在这里。",
    guidance: "先把这一小步做完。",
    root: "先看看它从哪里开始。",
    advice: "先做其中最小的一步。",
    outcome: "先看它现在有没有苗头。",
    focus: "先看清这里。"
  };

  function cardNoteFor(entry, object) {
    var card = entry.card;
    var text = entry.label + "是" + card.nameZh + ORIENT[entry.orientation] + "。" + fact(card, entry.orientation);
    text += (GUIDE_WORD[entry.positionKey] || "画面里，") + card.imagery;
    if (charLen(text) < 110) {
      var alt = entry.positionKey === "situation" ? "obstacle" : entry.positionKey === "obstacle" ? "guidance" : entry.positionKey === "focus" ? "obstacle" : "situation";
      var altLens = lensFor(entry, alt, object);
      text += altLens ? "从" + card.nameZh + "看，" + altLens.replace(/^面对[^，]+，/, "") : ("把" + card.nameZh + "放回" + object + "里看，先看它会把哪一步拖慢。");
    }
    return text;
  }

  function synthesisFor(intent, object, entries) {
    var names = entries.map(function (e) { return e.card.nameZh; });
    var ks = entries.map(function (e) { return keywords(e.card)[0] || e.card.nameZh; });
    var text = "";
    if (entries.length === 1) {
      text = corePhrase(entries[0].card, entries[0].orientation) + "。这张牌只给出一条线索，先把它当作可以验证的假设。";
      text += intent === "choice" ? "两边的代价不同，先选你更愿意承担的那一边。" : judgment(intent, object, 2);
      text += "先看它在这几天里怎么变化，再决定下一步。";
      text += "先看它在" + object + "里的位置，再决定下一步。";
      if (charLen(text) < 100) text += "先把它放回问题里看几天。";
    } else {
      text = names[0] + "、" + names[1] + "和" + names[2] + "连起来，" + ks[0] + "和" + ks[1] + "互相牵制，" + ks[2] + "是能先动的一点。";
      text += intent === "choice" ? "两边都有代价，先选你更愿意承担的那一边。" : judgment(intent, object, 2);
      text += "先看" + ks[0] + "和" + ks[1] + "各自要你付什么。";
      if (charLen(text) < 100) text += "再看" + object + "最近的节奏。";
      if (charLen(text) < 100) text += "先做" + ks[2] + "这一小步。";
      text += "先看" + object + "的下一步。";
      if (entries.length > 3) text += names[3] + "补充了一层。";
    }
    return text;
  }

  function actionFor(intent, object) {
    var body = pick({
      pivot: [
        "这周把" + object + "里最耗你的三件事写下来，标出每件该由谁负责；下次沟通只谈其中一件，谈完记下对方原话，不急着当场答应。",
        "接下来两周只记录、不推进：每天写下最耗你的一件事，以及当时你想立刻做什么；两周后再看这份记录，决定要不要动。",
        "今天先把" + object + "里最含糊的一条条件写成问题，找一个能回答的人问清楚；听到原话再决定下一步，不当场承诺。"
      ],
      fear: [
        "这两天找一个平静的时间，把最怕的那句话说完整；说完停住，不替对方补答案，也不当场逼一个结论，只记下对方怎么接。",
        "今天写下你最怕失去的那一样东西，再写一句：如果没有它，你还剩下什么；写完先不做决定，第二天再看。",
        "这周挑一次对话，只说事实和感受，不解释对方动机；说完听对方怎么接，把原话记下来，再决定下一次谈什么。"
      ],
      choice: [
        "今晚各写三条两个方向最坏的结果，标出你更愿意承担哪一边；明天只做一个小试探，做完记录感受，不追加承诺。",
        "这周各用半小时体验两个方向最小的一步，记录身体和情绪反应；不要一次比较完所有可能，先看哪边更愿意迈步。",
        "先排除那个一想起就耗尽的选项；剩下的那个，先用一件小事验证，记录结果，不急着把它定成终身决定。"
      ],
      timing: [
        "这周连续三天记录睡眠和精力，各打一个分；第四天只看记录，不写评价，再决定要不要动。",
        "今天写下你现在急的三件事；划掉两件不必须今天做的，只留一件，做完就停，不追加新的。",
        "先给自己两周恢复时间；这两周只做保养，不投简历、不做大决定，两周后再看状态。"
      ],
      self: [
        "今天把这件事里能控制和不能控制的分两列写下来，只做能控制那一列的最小一件；做完停住，不追加新的任务。",
        "今天留十分钟，写下你此刻最真实的反应；不解释、不评价，写完再决定下一步，不一次解决全部。",
        "这周找一个信任的人，只听你说二十分钟，不给你建议；说完看自己最想先动哪一步，只做那一小步。"
      ]
    }[intent] || ["今天留十分钟，把这件事里你能控制的部分写下来，只做其中最小的一件。"], 20261203, object);
    var ending = {
      pivot: " 先把这一件事做完，再谈去留。",
      fear: " 把这句话留到下一次对话里说。",
      choice: " 先做这个小试探，再决定。",
      timing: " 第四天只看事实，不写评价，先不急着动。",
      self: " 做完停住，不把整件事一次解决。"
    }[intent] || " 做完就停，不把整件事一次解决。";
    return body + ending;  }

  function reflectionFor(intent) {
    return pick({
      pivot: [
        "如果调整之后仍然被抽空，你还会留下吗？",
        "你更想离开的是这份工作，还是现在的节奏？",
        "如果没人催你，你还会现在就换吗？"
      ],
      fear: [
        "你更怕失去对方，还是更怕失去自己的边界？",
        "如果说出真实需要会让对方不高兴，你还愿意说吗？",
        "你上一次先照顾自己的感受，是什么时候？"
      ],
      choice: [
        "两边最坏的代价里，你更愿意承担哪一边？",
        "如果没人催你，你还会想在这周定下来吗？",
        "你更怕错过，还是更怕选错？"
      ],
      timing: [
        "如果没人催你，你还会现在动吗？",
        "你是在等时机，还是在等自己不怕？",
        "再等两周，你会更清楚，还是更耗？"
      ],
      self: [
        "这件事里，你最想先照顾自己的哪一部分？",
        "如果只解决一个小问题，你会先选哪一个？",
        "你对自己和对别人，用的是同一套标准吗？"
      ]
    }[intent] || ["如果只做一件小事，你会先选哪一件？"], 20261204, intent);
  }

  function interpret(input) {
    var question = String(input.question || "").slice(0, 120);
    var spread = spreadById(input.spreadId) || spreadById("three") || SPREADS[0];
    var entries = (input.cards || []).map(function (drawn, index) {
      var card = cardById(drawn.cardId) || {};
      var position = drawn.position || (spread && spread.positions[index]) || { key: "focus", label: LABELS.focus };
      return {
        cardId: card.id || drawn.cardId,
        card: card,
        orientation: drawn.orientation === "reversed" ? "reversed" : "upright",
        positionKey: position.key || "focus",
        label: position.label || LABELS[position.key] || "此刻"
      };
    }).filter(function (entry) { return entry.card && entry.card.id; });
    if (!entries.length) {
      // 理论上不应发生；退回安全空解读
      return {
        summary: "",
        cardNotes: [],
        synthesis: "",
        action: "",
        reflection: "",
        flags: ENGINE.flagsFor(question),
        spreadId: spread ? spread.id : "three",
        seed: input.seed
      };
    }
    var intent = detectIntent(question);
    var object = detectObject(question);
    return {
      summary: summaryFor(question, object, intent, entries),
      cardNotes: entries.map(function (entry) { return { cardId: entry.cardId, positionKey: entry.positionKey, orientation: entry.orientation, text: cardNoteFor(entry, object) }; }),
      synthesis: synthesisFor(intent, object, entries),
      action: actionFor(intent, object),
      reflection: reflectionFor(intent),
      flags: ENGINE.flagsFor(question),
      spreadId: spread ? spread.id : "three",
      seed: input.seed
    };
  }

  if (ENGINE) ENGINE.interpret = interpret;
  if (ENGINE) {
    ENGINE.lintReading = function (reading, question) {
      var issues = [];
      var fields = [reading.summary, reading.synthesis, reading.action, reading.reflection].concat((reading.cardNotes || []).map(function (n) { return n.text; }));
      var summaryLen = charLen(String(reading.summary || "").replace(/\s/g, ""));
      if (summaryLen < 180 || summaryLen > 260) issues.push("summary 长度越界：" + summaryLen);
      if (charLen(reading.synthesis) < 100 || charLen(reading.synthesis) > 160) issues.push("synthesis 长度越界：" + charLen(reading.synthesis));
      if (charLen(reading.action) < 60 || charLen(reading.action) > 100) issues.push("action 长度越界：" + charLen(reading.action));
      if (charLen(reading.reflection) > 30) issues.push("reflection 超过 30 字");
      if (!/[？?]$/.test(String(reading.reflection || "").trim())) issues.push("reflection 不是问句");
      (reading.cardNotes || []).forEach(function (note) {
        var len = charLen(note.text);
        if (len < 100 || len > 160) issues.push("cardNote 长度越界：" + len);
      });
      if (fields.some(function (text) { return /命中注定|注定|天生|逃不掉|灾|劫|大凶|破财|必中|一定会|灵验|大师|改运|转运|神谕|凶/.test(String(text || "")); })) {
        issues.push("命中禁用词");
      }
      return { ok: issues.length === 0, issues: issues, intent: detectIntent(question), object: detectObject(question) };
    };
    ENGINE.validateReading = function (data, expectedCardCount) {
      var issues = [];
      if (!data || typeof data !== "object") return { ok: false, issues: ["不是解读对象"] };
      if (charLen(String(data.summary || "").replace(/\s/g, "")) < 180) issues.push("summary 过短");
      if (charLen(String(data.summary || "").replace(/\s/g, "")) > 260) issues.push("summary 过长");
      (data.cardNotes || []).forEach(function (note, index) {
        if (charLen(note.text) < 100) issues.push("cardNotes[" + index + "] 过短");
        if (charLen(note.text) > 160) issues.push("cardNotes[" + index + "] 过长");
      });
      if ((data.cardNotes || []).length !== expectedCardCount) issues.push("cardNotes 数量不符");
      if (charLen(data.synthesis) < 100 || charLen(data.synthesis) > 160) issues.push("synthesis 长度越界");
      if (charLen(data.action) < 60 || charLen(data.action) > 100) issues.push("action 长度越界");
      if (charLen(data.reflection) > 30) issues.push("reflection 过长");
      return { ok: issues.length === 0, issues: issues };
    };
  }
  root.STAR_READING_V5 = { interpret: interpret };
})(typeof window !== "undefined" ? window : globalThis);
