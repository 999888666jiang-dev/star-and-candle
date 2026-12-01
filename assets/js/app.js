/* 星烛 Star & Candle · 应用脚本
 *
 * 纯静态 SPA，hash 路由：
 *   #/  #/ask  #/spread  #/ritual  #/reveal  #/reading  #/reading/<id>
 *   #/journal  #/cards  #/cards/<id>  #/method  #/privacy
 *
 * 纪律：
 *  - 用户输入 / 牌义 / 模型输出一律 textContent 渲染，不使用 HTML 字符串注入；
 *  - 固定文案取自 assets/data/copy.js；
 *  - 仪式与揭示的状态机在 assets/js/ceremony.js，解读规则在 assets/js/engine.js，
 *    可选 DeepSeek 解析在 assets/js/ai.js。
 */
(function () {
  "use strict";

  var COPY = window.STAR_COPY;
  var CARDS = window.TAROT_CARDS || [];
  var SPREADS = window.TAROT_SPREADS || [];
  var ENGINE = window.STAR_ENGINE;
  var AI = window.STAR_AI;

  var STORAGE = {
    draft: "star-candle.draft.v1",
    readings: "star-candle.readings.v1"
  };
  var SESSION = {
    current: "star-candle.current.v1",
    ceremony: "star-candle.ceremony.v1"
  };

  var app = document.getElementById("app");
  var siteNav = document.getElementById("site-nav");
  var navToggle = document.getElementById("nav-toggle");
  var drawer = document.getElementById("mobile-drawer");
  var drawerClose = document.getElementById("drawer-close");
  var liveRegion = document.getElementById("live-region");
  var skipLink = document.querySelector(".skip-link");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  var noticeTimer = null;
  var drawerOpen = false;
  var cleanups = [];
  var modalState = null;

  /* ---------------- 基础工具 ---------------- */

  function el(tag, props) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        var value = props[key];
        if (value === undefined || value === null || value === false) return;
        if (key === "class") {
          node.className = value;
        } else if (key === "text") {
          node.textContent = value;
        } else if (key === "on") {
          Object.keys(value).forEach(function (event) {
            node.addEventListener(event, value[event]);
          });
        } else if (key === "dataset") {
          Object.keys(value).forEach(function (dataKey) {
            node.dataset[dataKey] = value[dataKey];
          });
        } else if (value === true) {
          node.setAttribute(key, "");
        } else {
          node.setAttribute(key, value);
        }
      });
    }
    for (var i = 2; i < arguments.length; i += 1) {
      append(node, arguments[i]);
    }
    return node;
  }

  function append(parent, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) {
      child.forEach(function (item) {
        append(parent, item);
      });
      return;
    }
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }

  function announce(message) {
    if (liveRegion) liveRegion.textContent = message;
  }

  function onCleanup(fn) {
    cleanups.push(fn);
  }

  function runCleanups() {
    cleanups.forEach(function (fn) {
      try {
        fn();
      } catch (error) {
        /* 清理失败不影响新页面 */
      }
    });
    cleanups = [];
  }

  /* Lucide 轮廓图标（内联 SVG，16/20/24，currentColor） */
  var ICONS = {
    "arrow-right": [["path", { d: "M5 12h14" }], ["path", { d: "m12 5 7 7-7 7" }]],
    "arrow-left": [["path", { d: "m12 19-7-7 7-7" }], ["path", { d: "M19 12H5" }]],
    shuffle: [
      ["path", { d: "M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22" }],
      ["path", { d: "m18 2 4 4-4 4" }],
      ["path", { d: "M2 6h1.9c1.5 0 2.9.9 3.6 2.2" }],
      ["path", { d: "M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8" }],
      ["path", { d: "m18 14 4 4-4 4" }]
    ],
    bookmark: [["path", { d: "m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" }]],
    history: [
      ["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }],
      ["path", { d: "M3 3v5h5" }],
      ["path", { d: "M12 7v5l4 2" }]
    ],
    layers: [
      ["path", { d: "m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" }],
      ["path", { d: "m6.08 10.37-3.48 1.59a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83l-3.48-1.59" }]
    ],
    "book-open": [
      ["path", { d: "M12 7v14" }],
      ["path", { d: "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" }]
    ],
    info: [["circle", { cx: "12", cy: "12", r: "10" }], ["path", { d: "M12 16v-4" }], ["path", { d: "M12 8h.01" }]],
    "alert-circle": [
      ["circle", { cx: "12", cy: "12", r: "10" }],
      ["line", { x1: "12", x2: "12", y1: "8", y2: "12" }],
      ["line", { x1: "12", x2: "12.01", y1: "16", y2: "16" }]
    ],
    "trash-2": [
      ["path", { d: "M3 6h18" }],
      ["path", { d: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" }],
      ["path", { d: "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" }],
      ["line", { x1: "10", x2: "10", y1: "11", y2: "17" }],
      ["line", { x1: "14", x2: "14", y1: "11", y2: "17" }]
    ],
    x: [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]],
    menu: [
      ["line", { x1: "4", x2: "20", y1: "6", y2: "6" }],
      ["line", { x1: "4", x2: "20", y1: "12", y2: "12" }],
      ["line", { x1: "4", x2: "20", y1: "18", y2: "18" }]
    ],
    search: [["circle", { cx: "11", cy: "11", r: "8" }], ["path", { d: "m21 21-4.3-4.3" }]],
    check: [["path", { d: "M20 6 9 17l-5-5" }]],
    "rotate-ccw": [["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }], ["path", { d: "M3 3v5h5" }]]
  };

  function icon(name, size) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    if (size) {
      svg.setAttribute("width", String(size));
      svg.setAttribute("height", String(size));
    }
    (ICONS[name] || []).forEach(function (definition) {
      var node = document.createElementNS("http://www.w3.org/2000/svg", definition[0]);
      Object.keys(definition[1]).forEach(function (attribute) {
        node.setAttribute(attribute, definition[1][attribute]);
      });
      svg.append(node);
    });
    return svg;
  }

  function readJSON(storage, key, fallback) {
    try {
      var raw = storage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function writeJSON(storage, key, value) {
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function removeKey(storage, key) {
    try {
      storage.removeItem(key);
    } catch (error) {
      /* 忽略不可用存储 */
    }
  }

  /* ---------------- 草稿与记录 ---------------- */

  function readDraft() {
    var draft = readJSON(window.localStorage, STORAGE.draft, null);
    if (!draft || typeof draft !== "object") return { question: "", topic: "", spreadId: "" };
    return {
      question: typeof draft.question === "string" ? draft.question.slice(0, 120) : "",
      topic: typeof draft.topic === "string" ? draft.topic : "",
      spreadId: typeof draft.spreadId === "string" ? draft.spreadId : ""
    };
  }

  function saveDraft(patch) {
    var draft = readDraft();
    Object.keys(patch).forEach(function (key) {
      draft[key] = patch[key];
    });
    writeJSON(window.localStorage, STORAGE.draft, draft);
    return draft;
  }

  function readReadings() {
    var list = readJSON(window.localStorage, STORAGE.readings, []);
    return Array.isArray(list) ? list.filter(function (item) { return item && item.id && item.cardNotes; }) : [];
  }

  function writeReadings(list) {
    writeJSON(window.localStorage, STORAGE.readings, list.slice(0, 50));
  }

  function findReading(id) {
    return readReadings().filter(function (item) { return item.id === id; })[0] || null;
  }

  function saveReading(reading) {
    var list = readReadings().filter(function (item) { return item.id !== reading.id; });
    list.unshift(reading);
    writeReadings(list);
    return true;
  }

  function deleteReading(id) {
    writeReadings(readReadings().filter(function (item) { return item.id !== id; }));
  }

  function readCeremony() {
    var data = readJSON(window.sessionStorage, SESSION.ceremony, null);
    return data && Array.isArray(data.cards) && data.cards.length ? data : null;
  }

  function writeSession(key, value) {
    writeJSON(window.sessionStorage, key, value);
  }

  function readSession(key) {
    return readJSON(window.sessionStorage, key, null);
  }

  function resolveCard(cardId) {
    return CARDS.filter(function (card) { return card.id === cardId; })[0] || null;
  }

  function findReadingNote(reading, cardId, positionKey) {
    if (!reading || !Array.isArray(reading.cardNotes)) return null;
    var note = reading.cardNotes.filter(function (entry) { return entry.cardId === cardId; })[0];
    if (!note && positionKey) {
      note = reading.cardNotes.filter(function (entry) { return entry.positionKey === positionKey; })[0];
    }
    return note || null;
  }

  function findSpread(spreadId) {
    return SPREADS.filter(function (spread) { return spread.id === spreadId; })[0] || SPREADS[0] || null;
  }

  function topicLabel(topicId) {
    var topic = COPY.topics.filter(function (item) { return item.id === topicId; })[0];
    return topic ? topic.label : "其他";
  }

  function orientationLabel(orientation) {
    return orientation === "reversed" ? COPY.reading.orientation.reversed : COPY.reading.orientation.upright;
  }

  function formatDate(isoString) {
    var date = new Date(isoString);
    if (isNaN(date.getTime())) return "";
    var month = date.getMonth() + 1;
    var day = date.getDate();
    return date.getFullYear() + "-" + (month < 10 ? "0" + month : month) + "-" + (day < 10 ? "0" + day : day);
  }

  function newId() {
    var random = "0000" + Math.floor(Math.random() * 65536).toString(16);
    return "r-" + Date.now().toString(36) + "-" + random.slice(-4);
  }

  /* ---------------- 牌图 ---------------- */

  function cardImage(card, options) {
    var opts = options || {};
    var alt = opts.alt === undefined ? "" : opts.alt;
    var img = el("img", {
      class: opts.className || "card-img",
      src: card.image,
      srcset: card.image240 + " 240w, " + card.image + " 480w",
      sizes: opts.sizes || "(max-width: 480px) 30vw, 240px",
      width: "480",
      height: "826",
      decoding: "async",
      alt: alt
    });
    if (alt === "") {
      img.setAttribute("aria-hidden", "true");
    }
    img.loading = opts.eager ? "eager" : "lazy";
    return img;
  }

  function cardBack(options) {
    var opts = options || {};
    var img = el("img", {
      class: opts.className || "card-back-img",
      src: "assets/card-back-holo.svg",
      width: "1000",
      height: "1720",
      alt: "",
      "aria-hidden": "true",
      decoding: "async"
    });
    var step = 0;
    img.addEventListener("error", function () {
      if (step === 0) {
        step = 1;
        img.src = "assets/card-back-holo.png";
      } else if (step === 1) {
        step = 2;
        img.src = "assets/card-back.svg";
      }
    });
    img.loading = opts.eager ? "eager" : "lazy";
    return img;
  }

  /* 正常背面统一使用新「星门」卡背；旧 card-back.svg/png 只作加载失败兜底。 */
  var HOLO_BACK_IMAGE = (window.STAR_HOLO && window.STAR_HOLO.BACK_IMAGE) || "assets/card-back-holo.svg";
  var HOLO_MOBILE_MQ = window.matchMedia ? window.matchMedia("(max-width: 768px)") : null;

  function holoCard(card, options) {
    var opts = options || {};
    var host = el("div", { class: "holo-host" });
    var handle = null;
    var mobile = !!(HOLO_MOBILE_MQ && HOLO_MOBILE_MQ.matches);
    if (window.STAR_HOLO && typeof window.STAR_HOLO.create === "function") {
      handle = window.STAR_HOLO.create(host, {
        image: card.image,
        backImage: HOLO_BACK_IMAGE,
        alt: opts.alt || card.nameZh,
        preset: "gold",
        foilColor: "#c9a46b",
        intensity: mobile ? 0.18 : 0.24,
        scale: mobile ? 0.8 : 0.9,
        edgeSparkle: mobile ? 0.1 : 0.15,
        frame: 0,
        glare: mobile ? 0.15 : 0.2,
        tiltMax: mobile ? 5 : 8,
        hoverScale: mobile ? 1 : 1.015,
        radius: 12,
        idle: false,
        shadow: false,
        flipDuration: mobile ? 480 : 520,
        hintFront: mobile ? "轻点翻面 · 按住看箔光" : "移动指针看箔光 · 轻点翻面",
        hintBack: "轻点回到正面"
      });
    }
    if (!handle) {
      host.append(cardImage(card, { className: "holo-host__fallback", alt: opts.alt || "" }));
    }
    return { host: host, handle: handle };
  }

  /* ---------------- 共享组件 ---------------- */

  function safetyNote(extraLine) {
    var wrap = el("div", { class: "safety-note" }, el("p", { text: COPY.safety }));
    if (extraLine) wrap.append(el("p", { class: "safety-note__extra", text: extraLine }));
    return wrap;
  }

  /* 方法与边界 / 隐私：含 localStorage、API 密钥、公版来源等技术词的句子降为小字，
     正文只保留人话（设计师第二轮低优先项） */
  function proseLine(line) {
    var technical = /localStorage|sessionStorage|\bAPI\b|DeepSeek|api\.deepseek\.com|Wikimedia|GitHub|\bMIT\b|\bOFL\b|公有领域|公版文件|Rider-Waite|商标/.test(String(line));
    return el("p", { class: "prose__p" + (technical ? " prose__p--technical" : ""), text: line });
  }

  function cardBadge(text) {
    return el("span", { class: "badge", text: text });
  }

  function button(label, options) {
    var opts = options || {};
    var props = {
      class: "btn " + (opts.variant || "btn--secondary"),
      type: opts.type || "button",
      on: opts.on ? { click: opts.on } : undefined
    };
    if (opts.href) {
      props.href = opts.href;
      return el("a", props, opts.icon ? icon(opts.icon, 16) : null, label);
    }
    return el("button", props, opts.icon ? icon(opts.icon, 16) : null, label);
  }

  /* ---------------- 模态 ---------------- */

  function closeModal(returnFocus) {
    if (!modalState) return;
    var current = modalState;
    modalState = null;
    document.removeEventListener("keydown", current.onKeyDown, true);
    if (current.overlay.parentNode) current.overlay.parentNode.removeChild(current.overlay);
    document.body.classList.remove("has-modal");
    if (returnFocus !== false && current.previousFocus && typeof current.previousFocus.focus === "function") {
      current.previousFocus.focus();
    }
  }

  function openModal(options) {
    if (modalState) closeModal(false);
    var titleId = "modal-title";
    var previousFocus = document.activeElement;
    var overlay = el("div", { class: "modal" + (options.night ? " modal--night" : ""), role: "dialog", "aria-modal": "true", "aria-labelledby": titleId });
    var confirm = el("button", {
      class: "btn " + (options.danger ? "btn--danger" : "btn--primary"),
      type: "button",
      text: options.confirmLabel
    });
    var cancel = el("button", { class: "btn btn--ghost", type: "button", text: options.cancelLabel, on: { click: function () { closeModal(); } } });
    var panel = el(
      "div",
      { class: "modal__panel" },
      el("h2", { class: "heading", id: titleId, text: options.title }),
      options.body ? el("p", { class: "modal__body", text: options.body }) : null,
      el("div", { class: "modal__actions" }, confirm, cancel)
    );
    overlay.append(panel);
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) closeModal();
    });
    confirm.addEventListener("click", function () {
      closeModal(false);
      if (options.onConfirm) options.onConfirm();
    });
    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeModal();
        return;
      }
      if (event.key !== "Tab") return;
      var focusable = panel.querySelectorAll("button, a[href], input, [tabindex]:not([tabindex='-1'])");
      if (!focusable.length) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    modalState = { overlay: overlay, previousFocus: previousFocus, onKeyDown: onKeyDown };
    document.body.append(overlay);
    document.body.classList.add("has-modal");
    window.requestAnimationFrame(function () {
      overlay.classList.add("is-open");
      cancel.focus();
    });
  }

  /* ---------------- 卡牌检视 card-peek（第三轮 P0） ---------------- */

  function textLength(text) {
    return Array.from(String(text || "")).length;
  }

  function pickPeekContext(noteText) {
    var source = String(noteText || "").trim();
    if (!source) return "";
    var parts = source.split("。").map(function (part) { return part.trim(); }).filter(Boolean);
    var out = "";
    for (var index = 0; index < parts.length && index < 3; index += 1) {
      var sentence = parts[index] + "。";
      if (textLength(out + sentence) > 90) {
        if (!out) {
          var clauses = parts[index].split("，");
          for (var clauseIndex = 0; clauseIndex < clauses.length; clauseIndex += 1) {
            var clause = clauses[clauseIndex] + (clauseIndex < clauses.length - 1 ? "，" : "。");
            if (textLength(out + clause) > 90) break;
            out += clause;
          }
        }
        break;
      }
      out += sentence;
      if (textLength(out) >= 55) break;
    }
    if (!out) out = source.slice(0, 90);
    return out;
  }

  var cardPeekState = null;

  function setPageInert(value) {
    var selectors = [".skip-link", "#site-nav", "#main", ".site-footer"];
    selectors.forEach(function (selector) {
      var node = document.querySelector(selector);
      if (!node) return;
      if (value) node.setAttribute("inert", "");
      else node.removeAttribute("inert");
    });
  }

  function closeCardPeek() {
    if (!cardPeekState) return;
    var state = cardPeekState;
    cardPeekState = null;
    document.removeEventListener("keydown", state.onKeyDown, true);
    if (state.holo && typeof state.holo.destroy === "function") state.holo.destroy();
    if (state.overlay.parentNode) state.overlay.parentNode.removeChild(state.overlay);
    document.documentElement.classList.remove("has-card-peek");
    setPageInert(false);
    var focusTarget = state.trigger && state.trigger.isConnected ? state.trigger : state.previousFocus;
    if (focusTarget && typeof focusTarget.focus === "function") focusTarget.focus({ preventScroll: true });
    window.scrollTo(0, state.scrollY);
  }

  function openCardPeek(options) {
    var card = resolveCard(options.cardId);
    if (!card) return;
    if (cardPeekState) closeCardPeek();
    var orientation = options.orientation === "reversed" ? "reversed" : "upright";
    var orientationText = orientationLabel(orientation);
    var positionText = options.positionLabel || "";
    var contextText = pickPeekContext(options.noteText);
    if (!contextText) contextText = pickPeekContext(orientation === "upright" ? card.upright : card.reversed);
    var previousFocus = document.activeElement;
    var scrollY = window.scrollY;
    var titleId = "card-peek-title";
    var closeButton = el("button", { class: "btn btn--icon card-peek__close", type: "button", "aria-label": "关闭牌面检视", on: { click: closeCardPeek } }, icon("x", 20));
    var handle = el("div", { class: "card-peek__grab", "aria-hidden": "true" }, el("span", { class: "card-peek__handle" }));
    var holo = holoCard(card, { alt: card.nameZh + "，" + orientationText });
    var figure = el("figure", { class: "card-peek__figure card-peek__figure--holo" }, holo.host);
    var body = el(
      "div",
      { class: "card-peek__body" },
      el("p", { class: "eyebrow card-peek__eyebrow", text: [positionText, orientationText].filter(Boolean).join(" · ") }),
      el("h2", { class: "title card-peek__name", id: titleId, text: card.nameZh }),
      el("p", { class: "card-peek__en", text: card.nameEn + (card.numeral ? " · " + card.numeral : "") }),
      el(
        "section",
        { class: "card-peek__section" },
        el("h3", { class: "heading card-peek__section-title", text: "在这件事里" }),
        el("p", { class: "card-peek__context", text: contextText })
      ),
      el(
        "section",
        { class: "card-peek__section" },
        el("h3", { class: "heading card-peek__section-title", text: "画面里" }),
        el("p", { class: "card-peek__imagery", text: card.imagery })
      ),
      el("p", { class: "micro card-peek__keywords", text: "关键词：" + (card.keywords || []).slice(0, 4).join(" · ") }),
      el("button", { class: "btn btn--ghost card-peek__done", type: "button", text: "收好", on: { click: closeCardPeek } })
    );
    var panel = el(
      "div",
      { class: "card-peek__panel", role: "dialog", "aria-modal": "true", "aria-labelledby": titleId, tabindex: "-1" },
      handle,
      closeButton,
      el("div", { class: "card-peek__layout" }, figure, body)
    );
    var backdrop = el("div", { class: "card-peek__backdrop" });
    var overlay = el("div", { class: "card-peek" }, backdrop, panel);
    backdrop.addEventListener("click", closeCardPeek);

    function trapFocus(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCardPeek();
        return;
      }
      if (event.key !== "Tab") return;
      var focusable = panel.querySelectorAll("button, a[href], [tabindex]:not([tabindex='-1'])");
      if (!focusable.length) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    /* 移动端：仅在 handle / 顶部区域下滑 >80px 关闭，内容区滚动不受影响 */
    var dragStartY = null;
    handle.addEventListener("pointerdown", function (event) {
      dragStartY = event.clientY;
      handle.setPointerCapture && handle.setPointerCapture(event.pointerId);
      panel.classList.add("is-dragging");
    });
    handle.addEventListener("pointermove", function (event) {
      if (dragStartY === null) return;
      var dy = Math.max(0, event.clientY - dragStartY);
      panel.style.transform = "translateY(" + dy + "px)";
    });
    function endHandleDrag(event) {
      if (dragStartY === null) return;
      var dy = Math.max(0, event.clientY - dragStartY);
      dragStartY = null;
      panel.classList.remove("is-dragging");
      panel.style.transform = "";
      if (dy > 80) closeCardPeek();
    }
    handle.addEventListener("pointerup", endHandleDrag);
    handle.addEventListener("pointercancel", endHandleDrag);

    cardPeekState = { overlay: overlay, previousFocus: previousFocus, trigger: options.trigger || null, scrollY: scrollY, holo: holo.handle, onKeyDown: trapFocus };
    document.body.append(overlay);
    document.documentElement.classList.add("has-card-peek");
    setPageInert(true);
    document.addEventListener("keydown", trapFocus, true);
    window.requestAnimationFrame(function () {
      overlay.classList.add("is-open");
      panel.focus({ preventScroll: true });
    });
  }

  function bindCardPeek(node, options) {
    if (!node) return;
    var startX = null;
    var startY = null;
    var swiped = false;
    var payload = {};
    Object.keys(options || {}).forEach(function (key) { payload[key] = options[key]; });
    payload.trigger = node;
    node.addEventListener("pointerdown", function (event) {
      startX = event.clientX;
      startY = event.clientY;
      swiped = false;
    });
    node.addEventListener("pointerup", function (event) {
      if (startX === null) return;
      if (Math.abs(event.clientX - startX) > 6 && Math.abs(event.clientX - startX) > Math.abs(event.clientY - startY)) swiped = true;
    });
    node.addEventListener("click", function (event) {
      if (swiped) {
        swiped = false;
        return;
      }
      if (event) event.preventDefault();
      openCardPeek(payload);
    });
    if (node.tagName !== "BUTTON" && node.tagName !== "A") {
      node.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openCardPeek(payload);
        }
      });
    }
  }

  /* ---------------- 首页 ---------------- */

  function buildQuestionSlip(options) {
    var counter = null;
    var input = el("textarea", {
      class: "question-slip__input",
      id: options.id,
      rows: "3",
      maxlength: "120",
      placeholder: options.placeholder,
      spellcheck: "false",
      on: {
        input: function () {
          if (counter) counter.textContent = input.value.length + COPY.ask.countSuffix;
        }
      }
    });
    input.value = options.value || "";
    if (options.withCounter) {
      counter = el("span", { class: "counter tabular", text: input.value.length + COPY.ask.countSuffix });
    }
    return {
      node: el(
        "div",
        { class: "question-slip" },
        el("label", { class: "question-slip__label", for: options.id, text: options.label }),
        input,
        el("div", { class: "question-slip__foot" }, counter)
      ),
      input: input,
      counter: counter
    };
  }

  function examplesBlock(label, examples, onPick) {
    var wrap = el("div", { class: "examples" }, el("span", { class: "examples__label", text: label }));
    examples.forEach(function (example) {
      wrap.append(
        el("button", {
          class: "example",
          type: "button",
          text: example,
          on: {
            click: function () {
              onPick(example);
            }
          }
        })
      );
    });
    return wrap;
  }

  function renderHome() {
    var home = COPY.home;
    var draft = readDraft();
    var slip = buildQuestionSlip({
      id: "home-question",
      label: home.inputLabel,
      placeholder: home.inputPlaceholder,
      value: draft.question,
      withCounter: false
    });
    var examples = examplesBlock(home.examplesLabel, COPY.ask.examples, function (example) {
      slip.input.value = example;
      slip.input.focus();
    });
    examples.hidden = true;

    var form = el(
      "form",
      {
        class: "hero__form",
        novalidate: true,
        on: {
          submit: function (event) {
            event.preventDefault();
            var question = slip.input.value.trim().slice(0, 120);
            if (!question) {
              examples.hidden = false;
              slip.input.focus();
              announce(home.emptyHint);
              return;
            }
            saveDraft({ question: question });
            navigate("/ask");
          }
        }
      },
      slip.node,
      examples,
      el(
        "div",
        { class: "hero__cta-row" },
        el("button", { class: "btn btn--primary", type: "submit", text: home.primaryCta }),
        el("a", { class: "btn btn--secondary", href: "#/cards", text: home.secondaryCta })
      ),
      el("p", { class: "hero__safety", text: home.safetyMicro })
    );

    var deck = el(
      "div",
      { class: "hero__deck", "aria-hidden": "true" },
      cardBack({ className: "deck-card deck-card--back", eager: true }),
      cardBack({ className: "deck-card deck-card--front", eager: true })
    );

    var titleLines = home.title.split("，");
    var titleNode = el("h1", { class: "display hero__title", id: "hero-title" });
    if (titleLines.length === 2) {
      titleNode.append(el("span", { text: titleLines[0] + "，" }), el("span", { text: titleLines[1] }));
    } else {
      titleNode.textContent = home.title;
    }

    var hero = el(
      "section",
      { class: "container hero", "aria-labelledby": "hero-title" },
      el(
        "div",
        { class: "hero__copy" },
        el("span", { class: "eyebrow hero__eyebrow", text: home.eyebrow }),
        titleNode,
        el("p", { class: "lede hero__subtitle", text: home.subtitle }),
        form
      ),
      deck
    );

    var stepsSection = el(
      "section",
      { class: "container section", "aria-labelledby": "how-title" },
      el("h2", { class: "title", id: "how-title", text: home.stepsTitle }),
      el(
        "div",
        { class: "steps" },
        home.steps.map(function (step) {
          return el(
            "article",
            { class: "step" },
            el("span", { class: "numeral", text: step.numeral }),
            el("h3", { class: "heading", text: step.title }),
            el("p", { class: "body-text", text: step.desc })
          );
        })
      )
    );

    var spreadSection = el(
      "section",
      { class: "container section", "aria-labelledby": "spread-title" },
      el("h2", { class: "title", id: "spread-title", text: home.spreadTitle }),
      el("p", { class: "lede", text: home.spreadSub }),
      el(
        "div",
        { class: "spread-grid" },
        SPREADS.map(function (spread) {
          var meta = COPY.spreadMeta[spread.id] || { fit: "", desc: "" };
          return el(
            "article",
            { class: "spread-preview" },
            el("h3", { class: "heading", text: spread.nameZh + (spread.cardCount > 1 ? " · " + spread.cardCount + " 张" : " · 1 张") }),
            el(
              "p",
              { class: "spread-preview__meta" },
              el("span", { class: "tabular", text: spread.duration }),
              el("span", { text: "·", "aria-hidden": "true" }),
              el("span", { text: meta.fit })
            ),
            el("p", { class: "spread-preview__desc", text: meta.desc }),
            el("button", {
              class: "btn btn--ghost spread-preview__action",
              type: "button",
              text: home.spreadPick,
              on: {
                click: function () {
                  saveDraft({ spreadId: spread.id });
                  navigate("/ask");
                }
              }
            })
          );
        })
      )
    );

    var dailyQuestion = COPY.dailyQuestions[Math.floor(Date.now() / 86400000) % COPY.dailyQuestions.length];
    var dailySection = el(
      "section",
      { class: "container section", "aria-labelledby": "daily-title" },
      el("h2", { class: "title", id: "daily-title", text: home.dailyTitle }),
      el("p", { class: "lede", text: home.dailySub }),
      el(
        "div",
        { class: "daily" },
        el("div", { class: "daily__card" }, cardBack({ className: "daily__back" })),
        el(
          "div",
          { class: "daily__body" },
          el("p", { class: "daily__question", text: dailyQuestion }),
          el("button", {
            class: "btn btn--ghost",
            type: "button",
            text: home.dailyCta,
            on: {
              click: function () {
                saveDraft({ question: dailyQuestion });
                navigate("/ask");
              }
            }
          })
        )
      )
    );

    var trustSection = el(
      "section",
      { class: "container section", "aria-labelledby": "trust-title" },
      el(
        "div",
        { class: "container--reading" },
        el("h2", { class: "title", id: "trust-title", text: home.trustTitle }),
        el(
          "div",
          { class: "trust" },
          el(
            "div",
            { class: "trust__lines" },
            home.trustLines.map(function (line) {
              return el("p", { class: "trust__line", text: line });
            })
          ),
          el("a", { class: "trust__link", href: "#/method", text: home.trustLink + " →" })
        )
      )
    );

    append(app, [hero, stepsSection, spreadSection, dailySection, trustSection]);
  }

  /* ---------------- 定题 ---------------- */

  function renderAsk() {
    var ask = COPY.ask;
    var draft = readDraft();
    var selectedTopic = draft.topic || "";
    var slip = buildQuestionSlip({
      id: "ask-question",
      label: ask.inputLabel,
      placeholder: ask.inputPlaceholder,
      value: draft.question,
      withCounter: true
    });
    var examples = examplesBlock(ask.examplesLabel, ask.examples, function (example) {
      slip.input.value = example;
      slip.input.dispatchEvent(new Event("input", { bubbles: true }));
      slip.input.focus();
    });
    var chips = el("div", { class: "chips" });
    COPY.topics.forEach(function (topic) {
      var chip = el("button", {
        class: "chip",
        type: "button",
        text: topic.label,
        "aria-pressed": selectedTopic === topic.id ? "true" : "false",
        on: {
          click: function () {
            var pressed = chip.getAttribute("aria-pressed") === "true";
            chips.querySelectorAll(".chip").forEach(function (other) {
              other.setAttribute("aria-pressed", "false");
            });
            if (!pressed) {
              chip.setAttribute("aria-pressed", "true");
              selectedTopic = topic.id;
            } else {
              selectedTopic = "";
            }
          }
        }
      });
      chips.append(chip);
    });

    var form = el(
      "form",
      {
        class: "field",
        novalidate: true,
        on: {
          submit: function (event) {
            event.preventDefault();
            var question = slip.input.value.trim().slice(0, 120);
            if (!question) {
              examples.hidden = false;
              slip.input.focus();
              announce(ask.emptyHint);
              return;
            }
            saveDraft({ question: question, topic: selectedTopic });
            navigate("/spread");
          }
        }
      },
      slip.node,
      el("div", { class: "field" }, el("span", { class: "field__label", text: ask.topicsLabel + "（" + ask.topicsHint + "）" }), chips),
      examples,
      el(
        "div",
        { class: "page__actions" },
        el("button", { class: "btn btn--primary", type: "submit", text: ask.next }),
        el("button", {
          class: "btn btn--ghost",
          type: "button",
          text: ask.clear,
          on: {
            click: function () {
              slip.input.value = "";
              slip.input.dispatchEvent(new Event("input", { bubbles: true }));
              selectedTopic = "";
              chips.querySelectorAll(".chip").forEach(function (chip) {
                chip.setAttribute("aria-pressed", "false");
              });
              saveDraft({ question: "", topic: "" });
              announce(ask.cleared);
              slip.input.focus();
            }
          }
        })
      ),
      safetyNote(),
      el("p", { class: "micro", text: COPY.privacyLine })
    );

    append(
      app,
      el(
        "div",
        { class: "container container--reading page" },
        el("p", { class: "eyebrow page__step", text: ask.stepMeta }),
        el("div", { class: "page__head" }, el("h1", { class: "title", text: ask.title }), el("p", { class: "lede", text: ask.subtitle })),
        form
      )
    );
  }

  /* ---------------- 选阵 ---------------- */

  function renderSpread() {
    var copy = COPY.spread;
    var draft = readDraft();
    var selected = draft.spreadId && SPREADS.some(function (item) { return item.id === draft.spreadId; }) ? draft.spreadId : copy.defaultId;
    var options = el("div", { class: "spread-options" });
    var optionNodes = [];
    var pickNodes = [];
    function syncSpreadSelection() {
      optionNodes.forEach(function (node) {
        node.classList.toggle("is-selected", node.dataset.spreadId === selected);
      });
      pickNodes.forEach(function (node) {
        node.textContent = node.dataset.spreadId === selected ? "已选" : "选这个";
      });
    }
    SPREADS.forEach(function (spread, index) {
      var meta = COPY.spreadMeta[spread.id] || { fit: "", desc: "" };
      var input = el("input", {
        class: "spread-option__input",
        type: "radio",
        name: "spread",
        value: spread.id,
        id: "spread-" + spread.id,
        checked: spread.id === selected,
        on: {
          change: function () {
            saveDraft({ spreadId: spread.id });
            selected = spread.id;
            syncSpreadSelection();
          }
        }
      });
      var pick = el("span", { class: "spread-option__pick", dataset: { spreadId: spread.id }, text: selected === spread.id ? "已选" : "选这个" });
      pickNodes.push(pick);
      var option = el(
        "label",
        { class: "spread-option" + (spread.id === selected ? " is-selected" : ""), for: "spread-" + spread.id, dataset: { spreadId: spread.id } },
        input,
        el("span", { class: "spread-option__index", text: "0" + (index + 1), "aria-hidden": "true" }),
        el(
          "div",
          { class: "spread-option__body" },
          el(
            "div",
            { class: "spread-option__top" },
            el("h2", { class: "heading", text: spread.nameZh }),
            spread.cardCount > 3 ? el("span", { class: "badge", text: copy.deepBadge }) : el("span", { class: "badge", text: spread.cardCount + " 张" })
          ),
          el("p", { class: "spread-option__meta" }, el("span", { class: "tabular", text: spread.duration }), el("span", { text: "·", "aria-hidden": "true" }), el("span", { text: meta.fit })),
          el("p", { class: "spread-option__desc", text: meta.desc }),
          spread.cardCount > 1 ? el("span", { class: "spread-option__positions", text: spread.positions.map(function (position) { return position.label; }).join(" · ") }) : null,
          pick
        )
      );
      optionNodes.push(option);
      options.append(option);
    });

    var form = el(
      "form",
      {
        class: "spread-form",
        on: {
          submit: function (event) {
            event.preventDefault();
            var currentDraft = readDraft();
            if (!currentDraft.question) {
              announce("先写下你的问题。");
              navigate("/ask");
              return;
            }
            saveDraft({ spreadId: selected });
            navigate("/ritual");
          }
        }
      },
      el("fieldset", { class: "spread-form" }, el("legend", { class: "sr-only", text: "选择牌阵" }), options),
      el(
        "div",
        { class: "spread-actions" },
        button(copy.changeQuestion, { href: "#/ask", variant: "btn--ghost" }),
        el("button", { class: "btn btn--primary", type: "submit", text: copy.cta })
      )
    );

    append(
      app,
      el(
        "div",
        { class: "container page" },
        el("p", { class: "eyebrow page__step", text: copy.stepMeta }),
        el(
          "div",
          { class: "page__head" },
          el("h1", { class: "title", text: copy.title }),
          el("p", { class: "lede", text: copy.subtitle }),
          el(
            "ol",
            { class: "stepper", "aria-label": "进度" },
            [0, 1, 2].map(function (index) {
              return el("li", {
                class: "stepper__dot" + (index === 1 ? " is-active" : ""),
                "aria-current": index === 1 ? "step" : null,
                "aria-label": "第 " + (index + 1) + " 步"
              });
            })
          )
        ),
        form,
        el("p", { class: "micro", text: copy.ctaHint })
      )
    );
  }

  /* ---------------- 方法与边界 ---------------- */

  function renderMethod() {
    var copy = COPY.method;
    var sections = copy.sections.map(function (section) {
      return el(
        "section",
        { class: "prose__section" },
        el("h2", { class: "heading", text: section.title }),
        section.lines.map(function (line) {
          return proseLine(line);
        })
      );
    });
    var faq = el(
      "section",
      { class: "prose__section", id: "faq", "aria-labelledby": "faq-title" },
      el("h2", { class: "heading", id: "faq-title", text: copy.faqTitle }),
      el(
        "div",
        { class: "faq" },
        copy.faqs.map(function (item) {
          return el("div", { class: "faq__item" }, el("h3", { class: "faq__q", text: item.q }), el("p", { class: "faq__a", text: item.a }));
        })
      )
    );
    append(
      app,
      el(
        "div",
        { class: "container container--reading page" },
        el("h1", { class: "title", text: copy.title }),
        el("p", { class: "lede", text: copy.intro }),
        el("div", { class: "prose" }, sections, faq),
        safetyNote(COPY.interpretationNote),
        el("p", { class: "field" }, el("a", { class: "trust__link", href: "#/privacy", text: "了解隐私与数据 →" }))
      )
    );
  }

  /* ---------------- 隐私 ---------------- */

  function renderPrivacy() {
    var copy = COPY.privacy;
    var status = el("p", { class: "micro", role: "status", "aria-live": "polite" });
    var confirmRow = el("div", { class: "privacy-actions" });
    confirmRow.hidden = true;
    var clearButton = el("button", {
      class: "btn btn--secondary",
      type: "button",
      text: copy.clearButton,
      on: {
        click: function () {
          confirmRow.hidden = false;
          status.textContent = "";
          confirmRow.querySelector("button").focus();
        }
      }
    });
    confirmRow.append(
      el("span", { class: "micro notice--danger", text: copy.clearConfirm }),
      el("button", {
        class: "btn btn--danger",
        type: "button",
        text: copy.clearConfirmYes,
        on: {
          click: function () {
            removeKey(window.localStorage, STORAGE.draft);
            removeKey(window.localStorage, STORAGE.readings);
            removeKey(window.sessionStorage, SESSION.current);
            removeKey(window.sessionStorage, SESSION.ceremony);
            removeKey(window.sessionStorage, AI.KEY_STORAGE);
            confirmRow.hidden = true;
            status.textContent = copy.clearDone;
            announce(copy.clearDone);
            clearButton.focus();
          }
        }
      }),
      el("button", {
        class: "btn btn--ghost",
        type: "button",
        text: copy.clearCancel,
        on: {
          click: function () {
            confirmRow.hidden = true;
            clearButton.focus();
          }
        }
      })
    );
    append(
      app,
      el(
        "div",
        { class: "container container--reading page" },
        el("h1", { class: "title", text: copy.title }),
        el("p", { class: "lede", text: copy.intro }),
        el(
          "div",
          { class: "prose" },
          copy.sections.map(function (section) {
            return el(
              "section",
              { class: "prose__section" },
              el("h2", { class: "heading", text: section.title }),
              section.lines.map(function (line) {
                return proseLine(line);
              })
            );
          })
        ),
        el(
          "section",
          { class: "prose__section", "aria-labelledby": "clear-title" },
          el("h2", { class: "heading", id: "clear-title", text: copy.clearTitle }),
          proseLine(copy.clearDesc),
          el("div", { class: "privacy-actions" }, clearButton),
          confirmRow,
          status
        )
      )
    );
  }

  /* ---------------- 牌库 ---------------- */

  function renderCards(param) {
    if (param) {
      renderCardDetail(param);
      return;
    }
    var copy = COPY.cards;
    var filter = "all";
    var query = "";
    var grid = el("div", { class: "library-grid" });
    var count = el("p", { class: "micro library-count", role: "status", "aria-live": "polite" });
    var empty = el("div", { class: "empty-state", hidden: true }, el("p", { text: copy.empty }));
    var search = el("input", {
      class: "library-search",
      id: "library-search",
      type: "search",
      placeholder: copy.searchPlaceholder,
      autocomplete: "off",
      spellcheck: "false",
      "aria-label": copy.searchLabel
    });
    var chips = el("div", { class: "chips library-filters", role: "group", "aria-label": "按牌组筛选" });
    ["all", "major", "wands", "cups", "swords", "pentacles"].forEach(function (key) {
      var chip = el("button", {
        class: "chip",
        type: "button",
        text: copy.filters[key],
        "aria-pressed": key === "all" ? "true" : "false",
        dataset: { filter: key },
        on: {
          click: function () {
            filter = key;
            chips.querySelectorAll(".chip").forEach(function (other) {
              other.setAttribute("aria-pressed", other.dataset.filter === key ? "true" : "false");
            });
            apply();
          }
        }
      });
      chips.append(chip);
    });

    function matches(card) {
      var text = (card.nameZh + " " + card.nameEn + " " + (card.keywords || []).join(" ")).toLowerCase();
      var keyword = query.trim().toLowerCase();
      var queryOk = !keyword || text.indexOf(keyword) >= 0;
      var filterOk = filter === "all" || (filter === "major" ? card.arcana === "major" : card.suit === filter);
      return queryOk && filterOk;
    }

    function apply() {
      var list = CARDS.filter(matches);
      grid.textContent = "";
      list.forEach(function (card, index) {
        grid.append(
          el(
            "a",
            { class: "library-card", href: "#/cards/" + card.id },
            el("span", { class: "library-card__frame" }, cardImage(card, { className: "library-card__img", alt: card.nameZh + " · " + card.nameEn, eager: index < 3, sizes: "(max-width: 480px) 30vw, (max-width: 1024px) 22vw, 180px" })),
            el("span", { class: "library-card__name", text: card.nameZh }),
            el("span", { class: "library-card__en", text: card.nameEn })
          )
        );
      });
      empty.hidden = list.length > 0;
      count.textContent = copy.count.replace("{count}", String(list.length));
      announce(list.length ? "共 " + list.length + " 张牌。" : copy.empty);
    }

    search.addEventListener("input", function () {
      query = search.value;
      apply();
    });

    append(
      app,
      el(
        "div",
        { class: "container page" },
        el("h1", { class: "title", text: copy.title }),
        el("p", { class: "lede", text: copy.intro }),
        el("div", { class: "library-toolbar" }, el("label", { class: "field__label", for: "library-search", text: copy.searchLabel }), search),
        chips,
        count,
        grid,
        empty,
        safetyNote()
      )
    );
    apply();
  }

  function renderCardDetail(cardId) {
    var card = resolveCard(cardId);
    var copy = COPY.cards;
    if (!card) {
      append(app, el("div", { class: "container shell" }, el("div", { class: "shell__card" }, el("h1", { class: "title", text: "这张牌不在这里。" }), el("a", { class: "btn btn--primary", href: "#/cards", text: "返回牌库" }))));
      return;
    }
    var meta = [];
    if (card.arcana === "major") meta.push("大阿卡纳");
    else meta.push({ wands: "权杖", cups: "圣杯", swords: "宝剑", pentacles: "星币" }[card.suit] || "小阿卡纳");
    if (card.element) meta.push("元素 · " + card.element);
    if (card.planet) meta.push("行星 · " + card.planet);
    var holo = holoCard(card, { alt: card.nameZh + " · " + card.nameEn });
    if (holo.handle) {
      onCleanup(function () {
        holo.handle.destroy();
      });
    }
    var figure = el("div", { class: "card-detail__figure card-detail__figure--holo" }, holo.host);
    append(
      app,
      el(
        "div",
        { class: "container page card-detail" },
        el("a", { class: "back-link", href: "#/cards" }, icon("arrow-left", 16), copy.detailBack),
        el(
          "div",
          { class: "card-detail__layout" },
          figure,
          el(
            "div",
            { class: "card-detail__body" },
            el("p", { class: "eyebrow", text: card.numeral ? card.numeral + " · " + meta.join(" · ") : meta.join(" · ") }),
            el("h1", { class: "title", text: card.nameZh }),
            el("p", { class: "card-detail__en", text: card.nameEn }),
            el(
              "section",
              { class: "card-detail__section" },
              el("h2", { class: "heading", text: copy.upright }),
              el("p", { class: "body-text", text: card.upright })
            ),
            el(
              "section",
              { class: "card-detail__section" },
              el("h2", { class: "heading", text: copy.reversed }),
              el("p", { class: "body-text", text: card.reversed })
            ),
            el(
              "section",
              { class: "card-detail__section" },
              el("h2", { class: "heading", text: copy.imagery }),
              el("p", { class: "body-text", text: card.imagery }),
              el(
                "div",
                { class: "card-detail__keywords" },
                el("span", { class: "micro", text: copy.keywords + "：" }),
                card.keywords.map(function (keyword) {
                  return cardBadge(keyword);
                })
              )
            ),
            safetyNote()
          )
        )
      )
    );
  }

  /* ---------------- 我的记录 ---------------- */

  function renderJournal() {
    var copy = COPY.journal;
    var readings = readReadings();
    var status = el("p", { class: "micro", role: "status", "aria-live": "polite" });
    var list = el("div", { class: "journal-list" });
    if (!readings.length) {
      list.append(
        el(
          "div",
          { class: "empty-state" },
          el("p", { class: "empty-state__text", text: COPY.empty.journal }),
          el("a", { class: "btn btn--primary", href: "#/ask", text: copy.emptyAction })
        )
      );
    } else {
      readings.forEach(function (reading) {
        var spread = findSpread(reading.spreadId);
        var cards = (reading.cards || []).map(function (drawn) {
          var card = resolveCard(drawn.cardId);
          if (!card) return null;
          var note = findReadingNote(reading, card.id, drawn.position ? drawn.position.key : "");
          var node = el(
            "button",
            {
              class: "journal-card",
              type: "button",
              "aria-label": card.nameZh + " · " + orientationLabel(drawn.orientation) + "，打开牌面检视"
            },
            cardImage(card, {
              className: "journal-card__img",
              alt: card.nameZh + " · " + orientationLabel(drawn.orientation),
              sizes: "64px"
            }),
            el("span", { class: "journal-card__pos", text: drawn.position ? drawn.position.label : "" })
          );
          bindCardPeek(node, {
            cardId: card.id,
            orientation: drawn.orientation,
            positionLabel: drawn.position ? drawn.position.label : "",
            noteText: note ? note.text : ""
          });
          return node;
        });
        var item = el(
          "article",
          { class: "journal-item" },
          el(
            "div",
            { class: "journal-item__head" },
            el("p", { class: "micro tabular", text: copy.savedAt + " " + formatDate(reading.createdAt) }),
            el("p", { class: "micro", text: (spread ? spread.nameZh : "") + " · " + topicLabel(reading.topic) })
          ),
          el("h2", { class: "heading journal-item__question", text: reading.question || copy.noQuestion }),
          el("div", { class: "journal-item__cards", "aria-label": copy.cardsAria }, cards),
          el(
            "div",
            { class: "journal-item__actions" },
            el("a", { class: "btn btn--secondary", href: "#/reading/" + encodeURIComponent(reading.id), text: copy.open }),
            el("button", {
              class: "btn btn--ghost",
              type: "button",
              text: copy.delete,
              on: {
                click: function () {
                  openModal({
                    title: copy.deleteConfirm,
                    confirmLabel: copy.deleteYes,
                    cancelLabel: copy.deleteCancel,
                    danger: true,
                    onConfirm: function () {
                      deleteReading(reading.id);
                      var current = readSession(SESSION.current);
                      if (current && current.id === reading.id) removeKey(window.sessionStorage, SESSION.current);
                      removeKey(window.sessionStorage, SESSION.ceremony);
                      announce(copy.deleted);
                      renderCurrent();
                    }
                  });
                }
              }
            })
          )
        );
        list.append(item);
      });
    }
    append(
      app,
      el(
        "div",
        { class: "container page journal-page" },
        el("h1", { class: "title", text: copy.title }),
        el("p", { class: "lede", text: copy.intro }),
        status,
        list,
        el("p", { class: "micro", text: copy.countNote })
      )
    );
  }

  /* ---------------- 解读 ---------------- */

  function createReading(ceremony) {
    var result = ENGINE.interpret({
      question: ceremony.question,
      topic: ceremony.topic || "other",
      spreadId: ceremony.spreadId,
      cards: ceremony.cards,
      seed: ceremony.seed
    });
    return {
      id: newId(),
      createdAt: new Date().toISOString(),
      question: ceremony.question,
      topic: ceremony.topic || "other",
      spreadId: ceremony.spreadId,
      cards: ceremony.cards.map(function (card) {
        return {
          cardId: card.cardId,
          orientation: card.orientation,
          position: { key: card.position.key, label: card.position.label }
        };
      }),
      summary: result.summary,
      cardNotes: result.cardNotes,
      synthesis: result.synthesis,
      action: result.action,
      reflection: result.reflection,
      flags: result.flags,
      seed: result.seed,
      mode: "rule"
    };
  }

  function readingForRoute(param) {
    if (param) return findReading(param);
    return readSession(SESSION.current);
  }

  function updateStoredReading(reading) {
    if (!findReading(reading.id)) return;
    var list = readReadings().map(function (item) {
      return item.id === reading.id ? reading : item;
    });
    writeReadings(list);
  }

  function renderReading(param) {
    var reading = readingForRoute(param);
    var copy = COPY.reading;
    if (!reading) {
      append(
        app,
        el(
          "div",
          { class: "container shell" },
          el(
            "div",
            { class: "shell__card" },
            el("p", { class: "eyebrow", text: "READING" }),
            el("h1", { class: "title", text: copy.invalidTitle }),
            el("p", { class: "body-text", text: copy.invalidBody }),
            el("div", { class: "actions" }, el("a", { class: "btn btn--primary", href: "#/ask", text: copy.startOver }), el("a", { class: "btn btn--secondary", href: "#/journal", text: copy.backToJournal }))
          )
        )
      );
      return;
    }
    if (!param) writeSession(SESSION.current, reading);

    var spread = findSpread(reading.spreadId);
    var topic = topicLabel(reading.topic);
    var resolvedCards = (reading.cards || []).map(function (drawn) {
      return { drawn: drawn, card: resolveCard(drawn.cardId) };
    }).filter(function (item) { return item.card; });

    /* 阅读进度线 */
    var progressBar = el("div", { class: "reading-progress", "aria-hidden": "true" }, el("span", { class: "reading-progress__bar" }));
    var onScroll = function () {
      var scrollable = document.documentElement.scrollHeight - window.innerHeight;
      var ratio = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 1;
      var bar = progressBar.querySelector(".reading-progress__bar");
      if (bar) bar.style.transform = "scaleX(" + ratio + ")";
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onCleanup(function () {
      window.removeEventListener("scroll", onScroll);
    });
    onScroll();

    function orientationLabelOf(drawn) {
      return orientationLabel(drawn.orientation);
    }

    function miniCard(drawn, card, variant) {
      var note = findReadingNote(reading, card.id, drawn.position ? drawn.position.key : "");
      var node = el(
        "button",
        { class: "mini-card" + (variant ? " mini-card--" + variant : ""), type: "button", "aria-label": card.nameZh + " · " + orientationLabelOf(drawn) + "，打开牌面检视" },
        el("span", { class: "mini-card__figure" }, cardImage(card, { className: "mini-card__img", alt: card.nameZh + " · " + orientationLabelOf(drawn), sizes: "96px" })),
        el("span", { class: "mini-card__pos", text: drawn.position ? drawn.position.label : "" }),
        el("span", { class: "mini-card__name", text: card.nameZh }),
        cardBadge(orientationLabelOf(drawn))
      );
      bindCardPeek(node, {
        cardId: card.id,
        orientation: drawn.orientation,
        positionLabel: drawn.position ? drawn.position.label : "",
        noteText: note ? note.text : ""
      });
      return node;
    }

    var mobileStrip = el("div", { class: "reading-strip", "aria-label": copy.summaryAria }, resolvedCards.map(function (item) { return miniCard(item.drawn, item.card, "strip"); }));

    function section(key, children, extraClass) {
      return el(
        "section",
        { class: "reading-section" + (extraClass ? " " + extraClass : "") },
        el("p", { class: "micro reading-section__label", text: copy.sectionLabels[key] }),
        el("h2", { class: "heading", text: copy.sectionTitles[key] }),
        children
      );
    }

    /* 内容 v3：summary 必须按 \n\n 渲染成两段，不能是一个长墙 */
    function readingParagraphs(text) {
      var wrap = el("div", { class: "reading-summary" });
      String(text || "")
        .split(/\n\n+/)
        .map(function (part) { return part.trim(); })
        .filter(Boolean)
        .forEach(function (part) {
          wrap.append(el("p", { class: "reading-summary__p", text: part }));
        });
      return wrap;
    }

    var summarySection = section("summary", readingParagraphs(reading.summary));

    var notesChildren = el("div", { class: "reading-notes" });
    resolvedCards.forEach(function (item) {
      var positionKey = item.drawn.position ? item.drawn.position.key : "";
      var note = findReadingNote(reading, item.card.id, positionKey);
      var noteTitle = el(
        "button",
        { class: "reading-note__peek", type: "button", text: item.card.nameZh + " · " + item.card.nameEn + " · " + item.card.numeral },
        icon("info", 16)
      );
      bindCardPeek(noteTitle, {
        cardId: item.card.id,
        orientation: item.drawn.orientation,
        positionLabel: item.drawn.position ? item.drawn.position.label : "",
        noteText: note ? note.text : ""
      });
      notesChildren.append(
        el(
          "article",
          { class: "reading-note" },
          el("h3", { class: "heading reading-note__title" }, noteTitle),
          el(
            "p",
            { class: "reading-note__meta" },
            el("span", { text: (item.drawn.position ? item.drawn.position.label : "") }),
            cardBadge(orientationLabelOf(item.drawn))
          ),
          el("p", { class: "reading-note__text", text: note ? note.text : "" })
        )
      );
    });
    var notesSection = section("cardNotes", notesChildren);

    var synthesisSection = section("synthesis", el("p", { class: "reading-synthesis", text: reading.synthesis }));

    var actionSection = el(
      "section",
      { class: "reading-section reading-action" },
      el("p", { class: "micro reading-section__label", text: copy.sectionLabels.action }),
      el("h2", { class: "heading", text: copy.sectionTitles.action }),
      el("p", { class: "reading-action__text", text: reading.action }),
      el("p", { class: "micro", text: copy.actionNote })
    );

    var reflectionSection = el(
      "section",
      { class: "reading-section reading-reflection" },
      el("p", { class: "micro reading-section__label", text: copy.sectionLabels.reflection }),
      el("h2", { class: "heading", text: copy.sectionTitles.reflection }),
      el("p", { class: "reading-reflection__text", text: reading.reflection }),
      el("p", { class: "micro", text: copy.reflectionNote })
    );

    var flags = reading.flags || {};
    var flagSection = null;
    if (flags.crisis) {
      flagSection = el("div", { class: "safety-note safety-note--crisis" }, el("p", { text: COPY.crisis }));
    } else if (flags.professional) {
      flagSection = el(
        "div",
        { class: "safety-note" },
        el("p", { text: "你问到的这件事涉及医疗、法律、投资或心理领域，塔罗不能给出专业答案。牌面只提供一个整理情绪的视角，请优先咨询对应的专业人士。" })
      );
    }

    var disclosureSection = el(
      "section",
      { class: "reading-disclosure" },
      safetyNote(COPY.interpretationNote),
      el("p", { class: "micro reading-mode", text: reading.mode === "rule+ai" ? copy.modeAI : copy.modeRule })
    );

    /* AI 面板 */
    var aiPanel = buildAIPanel(reading, resolvedCards);

    /* 保存 / 再抽 / 删除 */
    var savedStatus = el("p", { class: "micro status-line", role: "status", "aria-live": "polite" });
    function isSaved() {
      return !!findReading(reading.id);
    }
    function doSave(targetButton, mirrorButton) {
      if (isSaved()) {
        savedStatus.textContent = copy.savedNote;
        announce(copy.savedNote);
        return;
      }
      var ok = saveReading(reading);
      if (!ok) {
        savedStatus.textContent = copy.saveFailed;
        announce(copy.saveFailed);
        return;
      }
      [targetButton, mirrorButton].forEach(function (node) {
        if (!node) return;
        node.textContent = copy.saved;
        node.setAttribute("aria-disabled", "true");
      });
      savedStatus.textContent = copy.savedNote;
      announce(copy.savedNote);
    }
    function doReDraw() {
      var draft = readDraft();
      saveDraft({ question: reading.question, topic: reading.topic, spreadId: reading.spreadId });
      if (!draft.question) saveDraft({ question: reading.question });
      navigate("/ritual");
    }
    function doDelete() {
      openModal({
        title: copy.deleteConfirmTitle,
        confirmLabel: copy.deleteConfirmYes,
        cancelLabel: copy.deleteCancel,
        danger: true,
        onConfirm: function () {
          deleteReading(reading.id);
          var current = readSession(SESSION.current);
          if (current && current.id === reading.id) removeKey(window.sessionStorage, SESSION.current);
          removeKey(window.sessionStorage, SESSION.ceremony);
          announce(copy.deleted);
          navigate("/journal");
        }
      });
    }
    function actionButtons(size) {
      var save = el("button", { class: "btn btn--primary" + (size === "mobile" ? " btn--block" : ""), type: "button", text: isSaved() ? copy.saved : copy.save, on: { click: function () { doSave(save, mirrorSave); } } });
      var mirrorSave = null;
      if (isSaved()) save.setAttribute("aria-disabled", "true");
      return { save: save, setMirror: function (node) { mirrorSave = node; } };
    }

    var desktopActions = actionButtons("desktop");
    var mobileActions = actionButtons("mobile");
    desktopActions.setMirror(mobileActions.save);
    mobileActions.setMirror(desktopActions.save);

    var aside = el(
      "aside",
      { class: "reading-aside", "aria-label": copy.summaryAria },
      el(
        "div",
        { class: "reading-aside__sticky" },
        el("h2", { class: "sr-only", text: copy.summaryAria }),
        el("div", { class: "reading-aside__cards" }, resolvedCards.map(function (item) { return miniCard(item.drawn, item.card, "aside"); })),
        desktopActions.save,
        el("button", { class: "btn btn--secondary", type: "button", text: copy.reDraw, on: { click: doReDraw } }),
        el("button", { class: "btn btn--ghost", type: "button", text: copy.delete, on: { click: doDelete } }),
        savedStatus
      )
    );

    var mobileBar = el(
      "div",
      { class: "reading-mobile-bar" },
      mobileActions.save,
      el("div", { class: "reading-mobile-bar__secondary" },
        el("button", { class: "btn btn--secondary", type: "button", text: copy.reDraw, on: { click: doReDraw } }),
        el("button", { class: "btn btn--ghost", type: "button", text: copy.delete, on: { click: doDelete } })
      )
    );

    mobileBar.setAttribute("aria-hidden", "true");
    mobileBar.inert = true;

    /* 阅读页固定保存条：初始隐藏；进入第三段 / 滚动约 35–50% 后出现；
       继续向下滚可收起，向上滚或到页尾再出现 */
    function setupReadingSaveBar(page, bar) {
      var revealed = false;
      var visible = false;
      var lastY = window.scrollY;
      var sections = page.querySelectorAll(".reading-section");

      function setVisible(next) {
        if (next === visible) return;
        visible = next;
        page.classList.toggle("is-bar-visible", next);
        bar.inert = !next;
        if (next) bar.removeAttribute("aria-hidden");
        else bar.setAttribute("aria-hidden", "true");
      }

      function update() {
        var y = window.scrollY;
        var max = document.documentElement.scrollHeight - window.innerHeight;
        var progress = max > 0 ? y / max : 1;
        var direction = y > lastY + 2 ? "down" : y < lastY - 2 ? "up" : "idle";
        lastY = y;
        var atBottom = max > 0 ? y >= max - 8 : true;
        var third = sections[2] || null;
        var thirdEntered = third ? third.getBoundingClientRect().top <= window.innerHeight * 0.7 : false;
        if (atBottom) {
          revealed = true;
          setVisible(true);
          return;
        }
        if (!revealed) {
          if (progress >= 0.42 || thirdEntered) {
            revealed = true;
            setVisible(true);
          }
          return;
        }
        if (direction === "down") setVisible(false);
        else if (direction === "up") setVisible(true);
      }

      setVisible(false);
      window.addEventListener("scroll", update, { passive: true });
      onCleanup(function () {
        window.removeEventListener("scroll", update);
      });
      update();
    }

    var article = el("article", { class: "reading-page" });
    append(article, [
      progressBar,
      el(
        "header",
        { class: "reading-head container" },
        el("p", { class: "eyebrow", text: (spread ? spread.nameZh : "") + " · " + topic + " · " + formatDate(reading.createdAt) }),
        el("h1", { class: "title reading-question", text: reading.question }),
        el("p", { class: "micro reading-head__meta", text: spread ? spread.positions.map(function (position) { return position.label; }).join(" · ") : "" })
      ),
      el(
        "div",
        { class: "reading-layout container" },
        el(
          "div",
          { class: "reading-main" },
          mobileStrip,
          flagSection,
          summarySection,
          notesSection,
          synthesisSection,
          actionSection,
          reflectionSection,
          disclosureSection,
          aiPanel
        ),
        aside
      ),
      mobileBar
    ]);
    /* ≤1024px 时页脚需要为底部固定保存条让出空间（见 app.css .has-reading-bar） */
    document.body.classList.add("has-reading-bar");
    append(app, article);
    setupReadingSaveBar(article, mobileBar);
  }

  function buildAIPanel(reading, resolvedCards) {
    var copy = COPY.ai;
    var status = el("p", { class: "micro status-line", role: "status", "aria-live": "polite" });
    var resultRegion = el("div", { class: "ai-result" });
    var keyInput = el("input", {
      class: "ai-key",
      id: "ai-key",
      type: "password",
      autocomplete: "off",
      spellcheck: "false",
      placeholder: copy.keyPlaceholder
    });
    keyInput.value = AI.getKey();
    var startButton = el("button", { class: "btn btn--secondary", type: "button", text: copy.start, disabled: true });
    var clearButton = el("button", { class: "btn btn--ghost", type: "button", text: copy.clear });

    function renderAIResult(value) {
      var blocks = [
        { label: copy.resultLabels.summary, text: value.summary, className: "reading-summary" },
        { label: copy.resultLabels.action, text: value.action, className: "reading-action__text" },
        { label: copy.resultLabels.reflection, text: value.reflection, className: "reading-reflection__text" }
      ];
      resultRegion.textContent = "";
      append(
        resultRegion,
        [
          el("h3", { class: "heading", text: copy.resultTitle }),
          el("p", { class: "micro", text: copy.resultNote }),
          blocks.map(function (block) {
            return el(
              "div",
              { class: "ai-result__block" },
              el("h4", { class: "ai-result__label", text: block.label }),
              el("p", { class: block.className, text: block.text || "" })
            );
          })
        ]
      );
    }

    function syncStartState() {
      startButton.disabled = keyInput.value.trim().length === 0;
    }
    keyInput.addEventListener("input", syncStartState);
    syncStartState();

    startButton.addEventListener("click", function () {
      var key = keyInput.value.trim();
      if (!key) {
        status.textContent = copy.needKey;
        announce(copy.needKey);
        keyInput.focus();
        return;
      }
      AI.setKey(key);
      startButton.disabled = true;
      startButton.textContent = copy.starting;
      status.textContent = copy.starting;
      AI.requestAI(
        {
          key: key,
          question: reading.question,
          topic: reading.topic,
          spreadId: reading.spreadId,
          cards: reading.cards
        },
        COPY
      ).then(function (result) {
        syncStartState();
        if (!result.ok) {
          startButton.textContent = copy.retry;
          status.textContent = result.message || COPY.errors.network;
          announce(result.message || COPY.errors.network);
          return;
        }
        startButton.textContent = copy.start;
        reading.ai = result.value;
        reading.mode = "rule+ai";
        updateStoredReading(reading);
        writeSession(SESSION.current, reading);
        renderAIResult(result.value);
        status.textContent = copy.success;
        announce(copy.success);
      });
    });

    clearButton.addEventListener("click", function () {
      AI.setKey("");
      keyInput.value = "";
      syncStartState();
      status.textContent = copy.cleared;
      announce(copy.cleared);
      keyInput.focus();
    });

    var tech = el(
      "details",
      { class: "ai-panel__tech" },
      el("summary", { class: "ai-panel__tech-summary", text: copy.techSummary }),
      el(
        "div",
        { class: "ai-panel__tech-body" },
        el("p", { class: "micro ai-panel__notice", text: copy.dataNotice }),
        el("p", { class: "micro", text: copy.keyHint }),
        el("p", { class: "micro", text: copy.providerNote }),
        clearButton
      )
    );

    var body = el(
      "div",
      { class: "ai-panel__body", id: "ai-panel-body" },
      el("p", { class: "ai-panel__intro", text: copy.intro }),
      el("label", { class: "field__label", for: "ai-key", text: copy.keyLabel }),
      keyInput,
      el("div", { class: "ai-panel__actions" }, startButton),
      tech,
      status,
      resultRegion
    );

    var details = el(
      "details",
      { class: "ai-panel__details", id: "ai-panel-details" },
      el("summary", { class: "ai-panel__summary", text: copy.entry }),
      body
    );

    if (reading.ai) {
      details.open = true;
      renderAIResult(reading.ai);
      status.textContent = copy.success;
    }

    return el(
      "section",
      { class: "ai-panel", id: "ai-panel" },
      el("h2", { class: "heading ai-panel__title", text: copy.panelTitle }),
      details
    );
  }

  /* ---------------- 壳页 / 404 ---------------- */

  function renderNotFound() {
    var copy = COPY.notFound;
    append(
      app,
      el(
        "div",
        { class: "container shell" },
        el(
          "div",
          { class: "shell__card" },
          el("span", { class: "eyebrow", text: copy.eyebrow }),
          el("h1", { class: "title", text: copy.title }),
          el("p", { class: "body-text", text: copy.body }),
          el(
            "div",
            { class: "actions" },
            copy.actions.map(function (action, index) {
              return el("a", { class: index === 0 ? "btn btn--primary" : "btn btn--secondary", href: action.href, text: action.label });
            })
          )
        )
      )
    );
  }

  /* ---------------- 路由 ---------------- */

  var PAGE_TITLES = {
    "/": "把问题交给星，把答案留给自己",
    "/ask": "定题",
    "/spread": "选阵",
    "/ritual": "仪式",
    "/reveal": "揭示",
    "/reading": "解读",
    "/journal": "我的记录",
    "/cards": "牌库",
    "/method": "方法与边界",
    "/privacy": "隐私"
  };

  var NAV_MATCH = {
    "/cards": "cards",
    "/method": "method",
    "/journal": "journal"
  };

  function currentRoute() {
    var hash = window.location.hash || "#/";
    var path = hash.slice(1);
    if (!path) path = "/";
    if (path.charAt(0) !== "/") path = "/" + path;
    var segments = path.split("/").slice(1).filter(Boolean);
    var root = "/" + (segments[0] || "");
    if (root === "/") return { path: "/", param: "" };
    return { path: root, param: segments.slice(1).join("/") };
  }

  function navigate(path, replace) {
    var target = "#" + path;
    if (window.location.hash === target) {
      renderCurrent();
      return;
    }
    if (replace) {
      window.location.replace(target);
    } else {
      window.location.hash = target;
    }
  }

  function setNavState(path) {
    var active = NAV_MATCH[path] || null;
    document.querySelectorAll(".nav-link[data-nav]").forEach(function (link) {
      if (active && link.dataset.nav === active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function setTitle(path) {
    var title = PAGE_TITLES[path];
    document.title = (title ? title + " · " : "") + "星烛";
  }

  function setChrome(path) {
    var night = path === "/ritual" || path === "/reveal";
    document.documentElement.setAttribute("data-mode", night ? "night" : "candle");
    document.body.classList.toggle("is-ceremony", night);
    /* 阅读页底部固定保存条只在本次渲染中按需加回（见 renderReading） */
    document.body.classList.remove("has-reading-bar");
  }

  function renderCurrent(isBoot) {
    var route = currentRoute();
    var path = route.path;
    if (!COPY || !ENGINE || !AI) return;

    /* 刷新 /run 直开仪式：回到选阵（问题保留）；揭示页刷新则直接显示结果 */
    if (isBoot && path === "/ritual") {
      navigate("/spread", true);
      return;
    }
    if (isBoot && path === "/reveal" && !readCeremony()) {
      navigate("/spread", true);
      return;
    }

    runCleanups();
    closeModal(false);
    app.textContent = "";

    setChrome(path);
    setNavState(path);

    if (path === "/") {
      renderHome();
    } else if (path === "/ask") {
      renderAsk();
    } else if (path === "/spread") {
      renderSpread();
    } else if (path === "/ritual") {
      if (!readDraft().question) {
        navigate("/ask", true);
        return;
      }
      var cleanup = window.STAR_CEREMONY.renderRitual(app, core, { boot: !!isBoot });
      if (typeof cleanup === "function") onCleanup(cleanup);
    } else if (path === "/reveal") {
      var cleanupReveal = window.STAR_CEREMONY.renderReveal(app, core);
      if (typeof cleanupReveal === "function") onCleanup(cleanupReveal);
    } else if (path === "/reading") {
      renderReading(route.param);
    } else if (path === "/journal") {
      renderJournal();
    } else if (path === "/cards") {
      renderCards(route.param);
    } else if (path === "/method") {
      renderMethod();
    } else if (path === "/privacy") {
      renderPrivacy();
    } else {
      renderNotFound();
    }

    setTitle(path);

    if (path === "/ritual" || path === "/reveal") {
      /* 仪式 / 揭示可能比视口高（小高度桌面、移动端）：从长页切进来时先回到顶部，
         保证「洗牌 / 跳过」与主 CTA 首屏可见 */
      window.scrollTo(0, 0);
      var focusTarget = app.querySelector(".ritual-cta, .reveal__skip, .reveal__cta");
      if (focusTarget) focusTarget.focus({ preventScroll: true });
      return;
    }

    window.scrollTo(0, 0);
    app.querySelectorAll("img[loading='lazy']").forEach(function () {
      /* 保持 lazy，不强制加载 */
    });
    if (isBoot) {
      var heading = app.querySelector("h1");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
      }
    }
  }

  /* ---------------- 导航与抽屉 ---------------- */

  function trapFocus(event) {
    if (!drawerOpen || event.key !== "Tab") return;
    var panel = drawer.querySelector(".drawer__panel");
    if (!panel) return;
    var focusable = panel.querySelectorAll("a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex='-1'])");
    if (!focusable.length) return;
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function openDrawer() {
    if (drawerOpen) return;
    drawerOpen = true;
    drawer.hidden = false;
    window.requestAnimationFrame(function () {
      drawer.classList.add("is-open");
    });
    navToggle.setAttribute("aria-expanded", "true");
    navToggle.setAttribute("aria-label", COPY.nav.closeMenu);
    document.body.style.overflow = "hidden";
    if (drawerClose) drawerClose.focus();
  }

  function closeDrawer(returnFocus) {
    if (!drawerOpen) return;
    drawerOpen = false;
    drawer.classList.remove("is-open");
    navToggle.setAttribute("aria-expanded", "false");
    navToggle.setAttribute("aria-label", COPY.nav.openMenu);
    document.body.style.overflow = "";
    var finish = function () {
      drawer.hidden = true;
    };
    if (reduceMotion.matches) finish();
    else window.setTimeout(finish, 320);
    if (returnFocus !== false && navToggle) navToggle.focus();
  }

  function bindChrome() {
    document.querySelectorAll("[data-drawer-close]").forEach(function (node) {
      node.addEventListener("click", function () {
        closeDrawer();
      });
    });
    navToggle.addEventListener("click", function () {
      if (drawerOpen) closeDrawer();
      else openDrawer();
    });
    if (drawerClose) drawerClose.addEventListener("click", function () {
      closeDrawer();
    });
    drawer.addEventListener("keydown", trapFocus);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && drawerOpen) {
        closeDrawer();
      }
    });
    window.addEventListener(
      "scroll",
      function () {
        siteNav.classList.toggle("is-scrolled", window.scrollY > 24);
      },
      { passive: true }
    );
    var desktop = window.matchMedia("(min-width: 481px)");
    if (desktop.addEventListener) {
      desktop.addEventListener("change", function (event) {
        if (event.matches) closeDrawer(false);
      });
    }
    window.addEventListener("resize", function () {
      if (window.innerWidth > 480) closeDrawer(false);
    });
    var disclosure = document.getElementById("footer-disclosure");
    if (disclosure) disclosure.textContent = COPY.interpretationNote;
    var footerYear = document.getElementById("footer-year");
    if (footerYear) footerYear.textContent = "© " + new Date().getFullYear() + " 星烛";
  }

  /* ---------------- 供仪式/揭示模块使用 ---------------- */

  var core = {
    copy: COPY,
    cards: CARDS,
    spreads: SPREADS,
    engine: ENGINE,
    ai: AI,
    storage: STORAGE,
    session: SESSION,
    navigate: navigate,
    announce: announce,
    readDraft: readDraft,
    saveDraft: saveDraft,
    readCeremony: readCeremony,
    writeSession: writeSession,
    readSession: readSession,
    saveSession: function (key, value) {
      writeSession(key, value);
    },
    removeSession: function (key) {
      removeKey(window.sessionStorage, key);
    },
    findSpread: findSpread,
    createReading: createReading,
    newId: newId,
    openModal: openModal,
    closeModal: closeModal,
    openCardPeek: openCardPeek,
    bindCardPeek: bindCardPeek,
    icon: icon,
    cardImage: cardImage,
    cardBack: cardBack,
    el: el,
    append: append,
    onCleanup: onCleanup,
    reduceMotion: reduceMotion,
    formatDate: formatDate,
    topicLabel: topicLabel,
    orientationLabel: orientationLabel,
    resolveCard: resolveCard,
    renderReading: function () {
      renderCurrent(false);
    }
  };

  /* ---------------- 启动 ---------------- */

  document.addEventListener("DOMContentLoaded", function () {
    bindChrome();
    renderCurrent(true);
  });

  window.addEventListener("hashchange", function () {
    if (drawerOpen) closeDrawer(false);
    renderCurrent(false);
  });

  window.STAR_CORE = core;
})();
