/* 星烛 · 可选 DeepSeek 解析（浏览器直连，仅在用户点击后请求）
 *
 * 纪律：
 *  - 密钥只存 sessionStorage，键名 ds_key；不写 localStorage / 记录 / URL / 日志；
 *  - 只有用户点击「开始解析」才发送；发送前由界面告知会发送问题与牌面；
 *  - 请求 https://api.deepseek.com/chat/completions（model: deepseek-chat），要求 JSON；
 *  - 前端校验结构、长度、禁用词；失败保留规则解读并给人话提示；
 *  - safety 与 AI 披露由前端固定注入，不交给模型生成。
 */
(function (root) {
  "use strict";

  var ENGINE = root.STAR_ENGINE;
  var KEY_STORAGE = "ds_key";
  var ENDPOINT = "https://api.deepseek.com/chat/completions";
  var MODEL = "deepseek-chat";
  var TIMEOUT_MS = 30000;

  var transport = root.fetch ? root.fetch.bind(root) : null;

  function getKey() {
    try {
      return root.sessionStorage.getItem(KEY_STORAGE) || "";
    } catch (error) {
      return "";
    }
  }

  function setKey(key) {
    try {
      if (key) root.sessionStorage.setItem(KEY_STORAGE, key);
      else root.sessionStorage.removeItem(KEY_STORAGE);
      return true;
    } catch (error) {
      return false;
    }
  }

  function topicLabel(copy, topicId) {
    var topic = (copy.topics || []).filter(function (item) { return item.id === topicId; })[0];
    return topic ? topic.label : "其他";
  }

  function spreadById(copy, spreadId) {
    var list = root.TAROT_SPREADS || [];
    return list.filter(function (spread) { return spread.id === spreadId; })[0] || null;
  }

  function buildMessages(input, copy) {
    var cards = input.cards || [];
    var spread = spreadById(copy, input.spreadId);
    var cardLines = cards.map(function (card, index) {
      var data = (root.TAROT_CARDS || []).filter(function (item) { return item.id === card.cardId; })[0] || {};
      var meaning = card.orientation === "upright" ? data.upright : data.reversed;
      return (
        (index + 1) + ". 位置：" + (card.position ? card.position.label : "") +
        "；牌：" + (data.nameZh || card.nameZh) + " · " + (data.nameEn || card.nameEn) + " · " + (data.numeral || card.numeral) +
        "；" + (card.orientation === "upright" ? "正位" : "逆位") +
        "；牌义要点：" + String(meaning || "").slice(0, 90)
      );
    });
    var system =
      "你是「星烛」的塔罗自我对话助手，只做自我反思解读，不预测命运、不替用户做决定。" +
      "请输出严格 JSON 对象，不要输出 JSON 以外的任何文字。字段：" +
      "summary（字符串，150–250 个中文字符，综合整组牌面）、" +
      "cardNotes（字符串数组，长度必须等于牌数，按牌的顺序，每项 80–120 个中文字符）、" +
      "action（字符串，60–100 个中文字符，一件今天或这周能做的具体小事）、" +
      "reflection（字符串，一句话问句，不超过 30 个中文字符）。" +
      "语气：第二人称、平视、不评判、短句、不用感叹号。" +
      "禁止：宿命论、恐惧营销、承诺结果、医疗/法律/投资建议；" +
      "禁用词：命中注定、注定、天生、逃不掉、灾、劫、大凶、破财、必中、一定会、灵验、大师、改运、转运、神谕、凶。" +
      "逆位只写「受阻、向内、延迟、需要调整」，不写凶险。不要生成 safety、disclaimer 或 AI 披露字段，前端会固定注入。";
    var user =
      "问题：" + String(input.question || "") + "\n" +
      "话题：" + topicLabel(copy, input.topic) + "\n" +
      "牌阵：" + (spread ? spread.nameZh : "塔罗牌阵") + "（" + cards.length + " 张）\n" +
      "牌面：\n" + cardLines.join("\n") + "\n" +
      "只使用上面给出的牌义事实，不要发明新的牌面象征；输出 JSON。";
    return [
      { role: "system", content: system },
      { role: "user", content: user }
    ];
  }

  function stripFence(text) {
    var value = String(text || "").trim();
    if (value.slice(0, 3) === "```") {
      value = value.replace(/^```[a-zA-Z]*\s*/, "").replace(/\s*```$/, "");
    }
    var start = value.indexOf("{");
    var end = value.lastIndexOf("}");
    if (start >= 0 && end > start) value = value.slice(start, end + 1);
    return value.trim();
  }

  function parseContent(content) {
    try {
      return JSON.parse(stripFence(content));
    } catch (error) {
      return null;
    }
  }

  function validateAIResult(data, cards) {
    var issues = [];
    if (!data || typeof data !== "object") {
      return { ok: false, issues: ["不是 JSON 对象"] };
    }
    var count = (cards || []).length;
    function checkText(name, text, min, max) {
      if (typeof text !== "string" || !text.trim()) {
        issues.push(name + " 缺失");
        return;
      }
      var length = ENGINE.charLen(text.trim());
      if (length < min) issues.push(name + " 过短: " + length);
      if (max && length > max) issues.push(name + " 过长: " + length);
      var hits = ENGINE.containsForbidden(text);
      if (hits.length) issues.push(name + " 命中禁用词: " + hits.join(","));
    }
    checkText("summary", data.summary, 150, 250);
    checkText("action", data.action, 60, 100);
    checkText("reflection", data.reflection, 4, 30);
    if (typeof data.reflection === "string" && !/[？?]$/.test(data.reflection.trim())) {
      issues.push("reflection 不是问句");
    }
    if (!Array.isArray(data.cardNotes)) {
      issues.push("cardNotes 不是数组");
    } else {
      if (count && data.cardNotes.length !== count) issues.push("cardNotes 数量 " + data.cardNotes.length + " != " + count);
      data.cardNotes.forEach(function (note, index) {
        checkText("cardNotes[" + index + "]", typeof note === "string" ? note : note && note.text, 80, 120);
      });
    }
    if (issues.length) return { ok: false, issues: issues };
    return {
      ok: true,
      issues: [],
      value: {
        summary: data.summary.trim(),
        cardNotes: data.cardNotes.map(function (note, index) {
          return { cardId: cards[index] ? cards[index].cardId : "", text: String(typeof note === "string" ? note : note.text).trim() };
        }),
        action: data.action.trim(),
        reflection: data.reflection.trim()
      }
    };
  }

  function friendlyError(status) {
    var copy = root.STAR_COPY;
    if (status === 401 || status === 403) {
      return "密钥好像不对，或者这个密钥没有权限。规则解读已经保留，可以检查后再试。";
    }
    if (status === 429) return "请求有点频繁，稍等一下再试。规则解读仍然保留。";
    if (status === 402) return "这个密钥的余额不足。规则解读仍然保留，可以换一个密钥再试。";
    return copy ? copy.errors.network : "网络好像走了会儿神。再试一次？";
  }

  function requestAI(input, copy) {
    return new Promise(function (resolve) {
      var key = String(input.key || "").trim();
      if (!key) {
        resolve({ ok: false, kind: "need-key", message: copy.ai.needKey });
        return;
      }
      if (!transport) {
        resolve({ ok: false, kind: "network", message: copy.errors.network });
        return;
      }
      var controller = root.AbortController ? new root.AbortController() : null;
      var timer = root.setTimeout(function () {
        if (controller) controller.abort();
      }, TIMEOUT_MS);
      var options = {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + key
        },
        body: JSON.stringify({
          model: MODEL,
          messages: buildMessages(input, copy),
          temperature: 0.7,
          max_tokens: 1600,
          response_format: { type: "json_object" }
        })
      };
      if (controller) options.signal = controller.signal;

      transport(ENDPOINT, options)
        .then(function (response) {
          if (!response.ok) {
            root.clearTimeout(timer);
            resolve({ ok: false, kind: "http", status: response.status, message: friendlyError(response.status) });
            return null;
          }
          return response.json().then(function (payload) {
            root.clearTimeout(timer);
            var content = payload && payload.choices && payload.choices[0] && payload.choices[0].message
              ? payload.choices[0].message.content
              : "";
            var parsed = parseContent(content);
            var validation = validateAIResult(parsed, input.cards);
            if (!validation.ok) {
              resolve({ ok: false, kind: "invalid", message: copy.ai.failed, issues: validation.issues });
              return;
            }
            resolve({ ok: true, value: validation.value });
          });
        })
        .catch(function (error) {
          root.clearTimeout(timer);
          var aborted = error && (error.name === "AbortError" || error.code === 20);
          resolve({
            ok: false,
            kind: aborted ? "timeout" : "network",
            message: aborted ? "DeepSeek 这次没有及时返回。规则解读仍然保留，可以再试一次。" : copy.errors.network
          });
        });
    });
  }

  /* 仅供离线自动化测试注入 fetch 桩；产品运行时不会调用 */
  function setTransportForTest(fn) {
    transport = fn;
  }

  root.STAR_AI = {
    KEY_STORAGE: KEY_STORAGE,
    ENDPOINT: ENDPOINT,
    MODEL: MODEL,
    TIMEOUT_MS: TIMEOUT_MS,
    getKey: getKey,
    setKey: setKey,
    buildMessages: buildMessages,
    parseContent: parseContent,
    validateAIResult: validateAIResult,
    requestAI: requestAI,
    setTransportForTest: setTransportForTest
  };
})(typeof window !== "undefined" ? window : globalThis);
