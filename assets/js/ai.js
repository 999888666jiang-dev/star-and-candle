/* 星烛 · 可选模型解析（浏览器直连，仅在用户点击后请求）
 *
 * 纪律：
 *  - 密钥只存 sessionStorage，键名 ds_key；不写 localStorage / 记录 / URL / 日志；
 *  - 只有用户点击「用自己的模型再读一遍」才发送；发送说明收在「会发送什么？」折叠里；
 *  - 一次解析最多 2 次请求：结构/长度不达标先自动重试一次（temperature 0.3），再失败才回退；
 *  - 新 schema 只有 3 个字段：summary / action / reflection；不再要求 cardNotes；
 *  - 长度软区间：summary 110–300、action 35–140、reflection 4–36 且以问号结尾；
 *    不做前端补字/截断；只清理 BOM / fence / 首尾杂质；
 *  - 面向用户只显示人话错误，不展示原始校验详情；safety 与 AI 披露由前端固定注入。
 */
(function (root) {
  "use strict";

  var ENGINE = root.STAR_ENGINE;
  var KEY_STORAGE = "ds_key";
  var ENDPOINT = "https://api.deepseek.com/chat/completions";
  var MODEL = "deepseek-chat";
  var TIMEOUT_MS = 30000;
  var MAX_ATTEMPTS = 2;
  var TEMPERATURE = 0.5;
  var RETRY_TEMPERATURE = 0.3;
  var MAX_TOKENS = 1000;
  var TOP_P = 0.9;
  var FREQUENCY_PENALTY = 0.2;

  /* 长度软区间：区间内直接接受；区间外才触发重试，不做前端补字/截断 */
  var SOFT_RANGES = {
    summary: [110, 300],
    action: [35, 140],
    reflection: [4, 36]
  };

  var FEW_SHOT = {
    summary:
      "接不接这份 offer，牌面没替你选。圣杯王牌承认那份心动是真的；圣杯八却在说，有些旧条件已经不够了。皇帝正位把问题落到条款上：职责、汇报、边界，哪一项没谈清，进去之后都要替它买单。真正要排的，是你不愿意放弃的那部分——是稳定、是成长，还是被看见。把这一项写下来，另外两项才有得谈。这三个答案没有对错，只看你更愿意为哪一个负责。",
    action: "今晚写两栏，留下和离开，各写三条你不想失去的东西；明早只看一遍，圈出两边都出现的那一项，再决定先谈哪一个。",
    reflection: "如果两边都会失去一点，你更愿意失去哪一边？"
  };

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

  function buildMessages(input, copy, attempt) {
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
      "你是「星烛」的塔罗自我对话助手。你的任务不是写第二份完整解读，而是给规则解读补一个不同角度。只输出一个 JSON 对象，不要 markdown/代码块/解释；字符串内不要换行。" +
      "字段：summary（字符串，150–200 个中文字符，2–3 句，第一句直接回应用户问题里的具体困境；不要以「这组牌」「你问的是…而这张牌」开头；至少提到一张牌的牌名或画面细节；指出一个具体张力（代价/需要/失去）；不要总结全文、不要排比）、" +
      "action（字符串，50–70 个中文字符，1–2 句，一件今天或这周可做的具体小事）、" +
      "reflection（字符串，8–24 个中文字符，一句具体问句，以「？」结尾）。" +
      "语气：第二人称、平视、不评判、短句、不用感叹号。" +
      "禁止句式：与其…不如…；不是…而是…；答案会在路上…；先允许自己…；这组牌…（作为开头）；值得被认真对待；连接会更清楚；你可以尝试；建议你；你应该；总的来说；首先/其次/最后。每篇「别急着」最多一次；禁止排比/对称句/段尾总结。" +
      "禁止 A/B 对称句：不要用「差别不在…而在…」「A 要…，B 要…」「选做…/选不做…」「接…/不接…」「留下…/走开…」这类句式。只有用户明确在二选一时，最多用一句说清两边的具体差别；其他问题只给一个具体观察，不强行凑两边。" +
      "禁止关键词罗列与排比：不要把三个关键词依次排开当作论点。" +
      "二选一问题：不替用户选；最多用一句说清两个方向各自要接受/面对什么，不能只说「先感受/答案在路上」。" +
      "禁止：宿命论、恐惧营销、承诺结果、医疗/法律/投资建议；逆位只写「受阻、向内、延迟、需要调整」，不写凶险。不要生成 safety、disclaimer 或 AI 披露字段，前端会固定注入。" +
      "声音示例（只学语气，不要照抄内容）：" + JSON.stringify(FEW_SHOT);

    var user =
      "问题：" + String(input.question || "") + "\n" +
      "话题：" + topicLabel(copy, input.topic) + "\n" +
      "牌阵：" + (spread ? spread.nameZh : "塔罗牌阵") + "（" + cards.length + " 张）\n" +
      "牌面：\n" + cardLines.join("\n") + "\n" +
      "只使用上面给出的牌义事实，不要发明新的牌面象征；输出 JSON。" +
      "这是规则解读之外的补充视角，不是第二份完整解读；不要重复规则解读的六段结构。若问题是二选一，请在 summary 里最多用一句写出两个方向的具体差别。";

    if (attempt && attempt > 1) {
      user += "\n上次输出不是合法 JSON 或不够完整。只返回 JSON，并补足 summary 150 字、action 50 字。";
    }

    return [
      { role: "system", content: system },
      { role: "user", content: user }
    ];
  }

  function stripFence(text) {
    var value = String(text || "").trim();
    /* 只清理 BOM / fence / 首尾杂质，不做内容改写或补字 */
    value = value.replace(/^\uFEFF/, "");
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

  function validateAIResult(data) {
    var issues = [];
    var kind = "parse";
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { ok: false, retry: true, kind: "parse", issues: ["不是 JSON 对象"] };
    }
    var fields = ["summary", "action", "reflection"];
    fields.forEach(function (field) {
      var value = data[field];
      if (typeof value !== "string" || !value.trim()) {
        issues.push(field + " 缺失或不是字符串");
        kind = "parse";
        return;
      }
      var text = value.trim();
      var hits = ENGINE.containsForbidden(text);
      if (hits.length) {
        issues.push(field + " 命中禁用词: " + hits.join(","));
        if (kind !== "parse") kind = "content";
      }
      var range = SOFT_RANGES[field];
      var length = ENGINE.charLen(text);
      if (length < range[0]) {
        issues.push(field + " 过短: " + length + " < " + range[0]);
        if (kind !== "parse") kind = "content";
      } else if (length > range[1]) {
        issues.push(field + " 过长: " + length + " > " + range[1]);
        if (kind !== "parse") kind = "content";
      }
    });
    if (typeof data.reflection === "string" && data.reflection.trim() && !/[？?]$/.test(data.reflection.trim())) {
      issues.push("reflection 不是问句");
      if (kind !== "parse") kind = "content";
    }
    if (issues.length) return { ok: false, retry: true, kind: kind, issues: issues };
    return {
      ok: true,
      value: {
        summary: data.summary.trim(),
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

  function requestOnce(input, copy, attempt) {
    return new Promise(function (resolve) {
      if (!transport) {
        resolve({ ok: false, retryable: false, kind: "network", message: copy.errors.network });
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
          Authorization: "Bearer " + String(input.key || "").trim()
        },
        body: JSON.stringify({
          model: MODEL,
          messages: buildMessages(input, copy, attempt),
          temperature: attempt > 1 ? RETRY_TEMPERATURE : TEMPERATURE,
          max_tokens: MAX_TOKENS,
          top_p: TOP_P,
          frequency_penalty: FREQUENCY_PENALTY,
          response_format: { type: "json_object" }
        })
      };
      if (controller) options.signal = controller.signal;

      transport(ENDPOINT, options)
        .then(function (response) {
          if (!response.ok) {
            root.clearTimeout(timer);
            resolve({ ok: false, retryable: false, kind: "http", status: response.status, message: friendlyError(response.status) });
            return null;
          }
          return response.json().then(function (payload) {
            root.clearTimeout(timer);
            var content = payload && payload.choices && payload.choices[0] && payload.choices[0].message
              ? payload.choices[0].message.content
              : "";
            var parsed = parseContent(content);
            if (parsed === null) {
              resolve({ ok: false, retryable: true, kind: "parse", message: copy.ai.parseError });
              return;
            }
            var validation = validateAIResult(parsed);
            if (!validation.ok) {
              resolve({
                ok: false,
                retryable: true,
                kind: validation.kind,
                message: validation.kind === "parse" ? copy.ai.parseError : copy.ai.incompleteError,
                issues: validation.issues
              });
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
            retryable: false,
            kind: aborted ? "timeout" : "network",
            message: aborted ? "模型这次没有及时返回。规则解读仍然保留，可以再试一次。" : copy.errors.network
          });
        });
    });
  }

  function requestAI(input, copy) {
    return new Promise(function (resolve) {
      var key = String(input.key || "").trim();
      if (!key) {
        resolve({ ok: false, kind: "need-key", message: copy.ai.needKey, attempts: 0 });
        return;
      }
      var attempts = 0;

      function run() {
        attempts += 1;
        requestOnce(input, copy, attempts).then(function (result) {
          if (result.ok) {
            result.attempts = attempts;
            resolve(result);
            return;
          }
          if (result.retryable && attempts < MAX_ATTEMPTS) {
            run();
            return;
          }
          result.attempts = attempts;
          resolve(result);
        });
      }

      run();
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
    MAX_ATTEMPTS: MAX_ATTEMPTS,
    TEMPERATURE: TEMPERATURE,
    RETRY_TEMPERATURE: RETRY_TEMPERATURE,
    SOFT_RANGES: SOFT_RANGES,
    getKey: getKey,
    setKey: setKey,
    buildMessages: buildMessages,
    parseContent: parseContent,
    validateAIResult: validateAIResult,
    requestAI: requestAI,
    setTransportForTest: setTransportForTest
  };
})(typeof window !== "undefined" ? window : globalThis);
