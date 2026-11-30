/* 星烛 · 仪式与揭示（星野）
 *
 * 节奏（动效与仪式感.md / 抽牌仪式_星野.md）：
 *   洗牌 900ms → 收拢 400ms → 切牌 480ms → 逐张抽牌 320ms
 *   揭示三拍：停 200ms → 转 640ms → 定 1200ms；多张错峰 80ms；文字延迟 ≥600ms；随时可跳过
 *
 * 纪律：只动 transform / opacity；无音效、粒子、回弹、常驻动画；
 *       prefers-reduced-motion 下缩短节奏并改用淡入；键盘可完成全流程。
 */
(function (root) {
  "use strict";

  var SHUFFLE_MS = 900;
  var GATHER_MS = 400;
  var CUT_MS = 480;
  var DRAW_MS = 320;
  var STOP_MS = 200;
  var TURN_MS = 640;
  var SETTLE_MS = 1200;
  var STAGGER_MS = 80;
  var LABEL_DELAY_MS = 220;
  var CTA_DELAY_MS = 300;

  function renderRitual(host, core) {
    var el = core.el;
    var copy = core.copy.ritual;
    var reduce = core.reduceMotion.matches;
    var timings = {
      shuffle: reduce ? 120 : SHUFFLE_MS,
      gather: reduce ? 80 : GATHER_MS,
      cut: reduce ? 120 : CUT_MS,
      draw: reduce ? 80 : DRAW_MS
    };
    var draft = core.readDraft();
    var spread = core.findSpread(draft.spreadId) || core.findSpread("three");
    var total = spread.cardCount;
    var planned = core.engine.draw(spread.id);
    var drawnCount = 0;
    var phase = "idle";
    var timers = [];
    var timeline = [];
    var disposed = false;

    function schedule(fn, delay) {
      var timer = window.setTimeout(function () {
        if (disposed) return;
        fn();
      }, delay);
      timers.push(timer);
      return timer;
    }

    function mark(event, detail) {
      timeline.push({ event: event, t: Math.round(window.performance.now()), phase: phase, detail: detail === undefined ? null : detail });
      root.__CEREMONY_TIMELINE = timeline;
    }

    var countLabel = el("p", { class: "micro ritual__count tabular", role: "status", "aria-live": "polite", text: copy.drawCount.replace("{count}", "0").replace("{total}", String(total)) });
    var guide = el("p", { class: "ritual__guide", text: copy.guide });
    var hint = el("p", { class: "micro ritual__hint", text: copy.leaveHint });
    var progress = el("ol", { class: "ceremony__steps", "aria-label": "仪式进度" });
    var stepLabels = [copy.progress[0], copy.progress[1], copy.progress[2]];
    var stepNodes = stepLabels.map(function (label, index) {
      var node = el("li", { class: "ceremony__step" }, el("span", { class: "ceremony__dot", "aria-hidden": "true" }), el("span", { class: "ceremony__step-label", text: label }));
      progress.append(node);
      return node;
    });

    var stack = el("span", { class: "ritual__stack", "aria-hidden": "true" });
    for (var index = 0; index < 12; index += 1) {
      stack.append(el("span", { class: "ritual__back" }, core.cardBack({ className: "ritual__back-img", eager: index === 0 })));
    }

    var drawnRow = el("div", { class: "ritual__drawn", "aria-hidden": "true" });
    var deckButton = el(
      "button",
      { class: "ritual__deck", id: "ritual-deck", type: "button", "aria-label": copy.deckLabel },
      stack
    );
    var deckWrap = el("div", { class: "ritual__deck-wrap" }, deckButton, drawnRow, countLabel);

    var exitButton = el(
      "button",
      { class: "btn btn--ghost ceremony__exit", type: "button", on: { click: confirmExit } },
      core.icon("x", 16),
      copy.exit
    );
    var topBar = el("header", { class: "ceremony__bar" }, exitButton, el("p", { class: "ceremony__kicker", text: spread.nameZh + " · " + total + " 张" }));

    var cta = el("button", { class: "btn ritual-cta ritual__cta", type: "button", text: copy.shuffleCta, on: { click: onPrimary } });

    function setPhase(next) {
      phase = next;
      ceremony.dataset.phase = next;
      stepNodes.forEach(function (node, stepIndex) {
        var activeIndex = next === "idle" || next === "shuffling" ? 0 : next === "cutting" || next === "cut-done" ? 1 : 2;
        node.classList.toggle("is-active", stepIndex === activeIndex);
        node.classList.toggle("is-done", stepIndex < activeIndex);
        if (stepIndex === activeIndex) node.setAttribute("aria-current", "step");
        else node.removeAttribute("aria-current");
      });
    }

    function setCta(label, busy) {
      cta.textContent = label;
      /* 不真正 disabled：保持键盘焦点；忙碌阶段由 onPrimary 的 phase 判断忽略点击 */
      if (busy) cta.setAttribute("aria-disabled", "true");
      else cta.removeAttribute("aria-disabled");
    }

    function updateCount() {
      countLabel.textContent = copy.drawCount.replace("{count}", String(drawnCount)).replace("{total}", String(total));
    }

    function setDrawnDisabled(value) {
      if (value) deckButton.setAttribute("aria-disabled", "true");
      else deckButton.removeAttribute("aria-disabled");
    }

    function startShuffle() {
      if (phase !== "idle") return;
      setPhase("shuffling");
      setDrawnDisabled(true);
      setCta(copy.shuffling, true);
      ceremony.classList.add("is-shuffling");
      mark("shuffle:start");
      schedule(function () {
        ceremony.classList.remove("is-shuffling");
        ceremony.classList.add("is-gathering");
      }, timings.shuffle);
      schedule(function () {
        ceremony.classList.remove("is-gathering");
        setPhase("cutting");
        setCta(copy.cutCta, false);
        guide.textContent = copy.cutHint;
        setDrawnDisabled(false);
        mark("shuffle:end");
        core.announce(copy.cutHint);
      }, timings.shuffle + timings.gather);
    }

    function doCut() {
      if (phase !== "cutting") return;
      setPhase("cut-done");
      setDrawnDisabled(true);
      setCta(copy.cutCta, true);
      ceremony.classList.add("is-cutting");
      mark("cut:start");
      schedule(function () {
        ceremony.classList.remove("is-cutting");
        setPhase("drawing");
        setCta(copy.drawCta, false);
        guide.textContent = copy.drawState;
        setDrawnDisabled(false);
        mark("cut:end");
        core.announce(copy.drawState);
      }, timings.cut);
    }

    function doDraw() {
      if (phase !== "drawing" || drawnCount >= total) return;
      var plannedCard = planned.cards[drawnCount];
      var card = core.resolveCard(plannedCard.cardId);
      var item = el("span", { class: "ritual__drawn-card" }, core.cardBack({ className: "ritual__drawn-back", eager: true }));
      drawnRow.append(item);
      window.requestAnimationFrame(function () {
        item.classList.add("is-in");
      });
      drawnCount += 1;
      updateCount();
      mark("draw", drawnCount);
      ceremony.classList.add("is-drawing");
      core.announce(
        core.copy.ritual.drawnAnnounce
          .replace("{card}", card ? card.nameZh : "")
          .replace("{orientation}", core.orientationLabel(plannedCard.orientation))
      );
      if (drawnCount === total) {
        setPhase("ready");
        setCta(copy.finishCta, false);
        setDrawnDisabled(true);
        guide.textContent = copy.ready;
        mark("draw:done");
      } else {
        setCta(copy.drawCta, false);
      }
    }

    function finish() {
      if (phase !== "ready") return;
      var ceremonyData = {
        question: draft.question,
        topic: draft.topic || "other",
        spreadId: spread.id,
        cards: planned.cards,
        seed: planned.seed,
        createdAt: new Date().toISOString()
      };
      core.readCeremony(); /* 读取一次以确认 sessionStorage 可用 */
      core.saveSession(core.session.ceremony, ceremonyData);
      mark("finish");
      core.navigate("/reveal");
    }

    function onPrimary() {
      if (phase === "idle") startShuffle();
      else if (phase === "cutting") doCut();
      else if (phase === "drawing") doDraw();
      else if (phase === "ready") finish();
    }

    deckButton.addEventListener("click", function () {
      if (phase === "idle") startShuffle();
      else if (phase === "cutting") doCut();
      else if (phase === "drawing") doDraw();
    });

    function confirmExit() {
      core.openModal({
        title: copy.exitTitle,
        body: copy.exitBody,
        confirmLabel: copy.exitQuit,
        cancelLabel: copy.exitContinue,
        night: true,
        danger: true,
        onConfirm: function () {
          mark("exit");
          core.navigate("/spread");
        }
      });
    }

    var ceremony = el(
      "div",
      { class: "ceremony ritual", "data-phase": "idle" },
      topBar,
      el("div", { class: "ritual__stage" }, deckWrap, guide, progress, cta, hint)
    );

    host.append(ceremony);
    setPhase("idle");
    updateCount();
    mark("render");
    window.requestAnimationFrame(function () {
      ceremony.classList.add("is-ready");
    });
    if (cta) {
      /* 让键盘用户进入页面即可操作 */
      schedule(function () {
        if (document.activeElement === document.body) cta.focus({ preventScroll: true });
      }, 60);
    }

    return function cleanup() {
      disposed = true;
      timers.forEach(function (timer) {
        window.clearTimeout(timer);
      });
      timers = [];
    };
  }

  function renderReveal(host, core, options) {
    var el = core.el;
    var copy = core.copy.reveal;
    var readingCopy = core.copy.reading;
    var reduce = core.reduceMotion.matches;
    var ceremonyData = core.readCeremony();
    if (!ceremonyData) {
      core.navigate("/spread", true);
      return null;
    }
    var boot = !!(options && options.boot);
    var spread = core.findSpread(ceremonyData.spreadId) || core.findSpread("three");
    var resolved = ceremonyData.cards.map(function (drawn) {
      return { drawn: drawn, card: core.resolveCard(drawn.cardId) };
    }).filter(function (item) { return item.card; });
    var timeline = [];
    var timers = [];
    var disposed = false;

    /* 解读在揭示页一次性生成（规则引擎，即时），保存在当前会话里 */
    var existing = core.readSession(core.session.current);
    var reading = null;
    if (existing && existing.seed === ceremonyData.seed && existing.spreadId === ceremonyData.spreadId) {
      reading = existing;
    } else {
      reading = core.createReading(ceremonyData);
      core.saveSession(core.session.current, reading);
    }

    function schedule(fn, delay) {
      var timer = window.setTimeout(function () {
        if (disposed) return;
        fn();
      }, delay);
      timers.push(timer);
    }

    function mark(event, detail) {
      timeline.push({ event: event, t: Math.round(window.performance.now()), reduce: reduce, detail: detail === undefined ? null : detail });
      root.__REVEAL_TIMELINE = timeline;
    }

    var exitButton = el(
      "button",
      { class: "btn btn--ghost ceremony__exit", type: "button", on: { click: confirmExit } },
      core.icon("x", 16),
      core.copy.ritual.exit
    );
    var skipButton = el("button", {
      class: "btn btn--secondary reveal__skip",
      type: "button",
      text: copy.skip,
      on: {
        click: function () {
          skipAll("user");
        }
      }
    });
    var topBar = el("header", { class: "ceremony__bar" }, exitButton, skipButton);

    var wait = el("p", { class: "reveal__wait", text: copy.wait });
    var cardsWrap = el("div", { class: "reveal__cards" });
    var figures = [];
    var labels = [];
    var lines = [];

    resolved.forEach(function (item, index) {
      var alt = item.card.nameZh + " · " + core.orientationLabel(item.drawn.orientation);
      var back = el("img", { class: "reveal-card__back", src: "assets/card-back.svg", width: "1000", height: "1720", alt: "", "aria-hidden": "true", decoding: "async" });
      back.loading = "eager";
      back.classList.add("reveal-card__back");
      var face = el("img", {
        class: "reveal-card__face",
        src: item.card.image,
        srcset: item.card.image240 + " 240w, " + item.card.image + " 480w",
        sizes: "(max-width: 768px) 108px, 560px",
        width: "480",
        height: "826",
        alt: alt,
        decoding: "async"
      });
      face.loading = "eager";
      var inner = el("div", { class: "reveal-card__inner" }, back, face);
      var frame = el("div", { class: "reveal-card__frame" }, inner);
      var line = el("span", { class: "reveal-card__line", "aria-hidden": "true" });
      var label = el(
        "figcaption",
        { class: "reveal-card__label", hidden: true },
        el("span", { class: "reveal-card__position", text: item.drawn.position ? item.drawn.position.label : "" }),
        el(
          "span",
          { class: "reveal-card__name" },
          el("span", { class: "reveal-card__zh", text: item.card.nameZh }),
          el("span", { class: "reveal-card__en", text: " · " + item.card.nameEn }),
          el("span", { class: "reveal-card__numeral", text: " · " + item.card.numeral })
        ),
        el("span", { class: "badge", text: core.orientationLabel(item.drawn.orientation) })
      );
      var figure = el("figure", { class: "reveal-card", "data-index": String(index) }, frame, line, label);
      cardsWrap.append(figure);
      figures.push(figure);
      labels.push(label);
      lines.push(line);
    });

    var cta = el(
      "a",
      { class: "btn ritual-cta reveal__cta", href: "#/reading", hidden: true },
      copy.cta
    );
    cta.addEventListener("click", function () {
      mark("cta:click");
    });

    var ceremony = el(
      "div",
      { class: "ceremony reveal", "data-count": String(resolved.length), "data-phase": "revealing" },
      topBar,
      el("div", { class: "reveal__stage" }, wait, cardsWrap, el("div", { class: "reveal__footer" }, cta))
    );
    host.append(ceremony);
    window.requestAnimationFrame(function () {
      ceremony.classList.add("is-ready");
    });

    function showCta(message) {
      cta.hidden = false;
      mark("cta:show");
      if (message) core.announce(message);
      schedule(function () {
        cta.focus({ preventScroll: true });
      }, 60);
    }

    function confirmExit() {
      core.openModal({
        title: core.copy.ritual.exitTitle,
        body: core.copy.ritual.exitBody,
        confirmLabel: core.copy.ritual.exitQuit,
        cancelLabel: core.copy.ritual.exitContinue,
        night: true,
        danger: true,
        onConfirm: function () {
          mark("exit");
          core.removeSession(core.session.ceremony);
          core.removeSession(core.session.current);
          core.navigate("/spread");
        }
      });
    }

    function skipAll(source) {
      timers.forEach(function (timer) {
        window.clearTimeout(timer);
      });
      timers = [];
      figures.forEach(function (figure, index) {
        figure.classList.add("is-flipped", "is-settled", "is-labeled", "is-instant");
        labels[index].hidden = false;
        lines[index].classList.add("is-full");
      });
      ceremony.dataset.phase = "done";
      skipButton.disabled = true;
      mark("skip", source);
      showCta(copy.skipped);
    }

    function settleSequence() {
      var offsets = resolved.map(function (item, index) {
        var turnStart = STOP_MS + index * STAGGER_MS;
        return {
          stopStart: index * STAGGER_MS,
          turnStart: turnStart,
          turnEnd: turnStart + TURN_MS,
          settleEnd: turnStart + TURN_MS + SETTLE_MS,
          labelAt: turnStart + TURN_MS + SETTLE_MS + LABEL_DELAY_MS
        };
      });
      offsets.forEach(function (offset, index) {
        schedule(function () {
          figures[index].classList.add("is-selected");
          mark("stop:start", index);
        }, offset.stopStart);
        schedule(function () {
          figures[index].classList.add("is-turning");
          mark("turn:start", index);
        }, offset.turnStart);
        schedule(function () {
          mark("turn:end", index);
          mark("settle:start", index);
          /* 「定」阶段开始画 2px 进度线，1200ms 画完即进入文字 */
          lines[index].classList.add("is-drawing");
        }, offset.turnEnd);
        schedule(function () {
          mark("settle:end", index);
          figures[index].classList.add("is-settled");
        }, offset.settleEnd);
        schedule(function () {
          figures[index].classList.add("is-labeled");
          labels[index].hidden = false;
          mark("label", index);
        }, offset.labelAt);
      });
      var last = offsets[offsets.length - 1];
      var ctaAt = last ? last.labelAt + CTA_DELAY_MS : 600;
      schedule(function () {
        ceremony.dataset.phase = "done";
        showCta(copy.hint);
      }, ctaAt);
    }

    function reducedSequence() {
      resolved.forEach(function (item, index) {
        schedule(function () {
          figures[index].classList.add("is-reduced-fade");
          mark("reduced:card", index);
        }, index * STAGGER_MS);
        schedule(function () {
          figures[index].classList.add("is-flipped", "is-settled", "is-labeled");
          labels[index].hidden = false;
          lines[index].classList.add("is-full");
          mark("label", index);
        }, index * STAGGER_MS + 200);
      });
      var ctaAt = (resolved.length - 1) * STAGGER_MS + 200 + 100;
      schedule(function () {
        ceremony.dataset.phase = "done";
        showCta(copy.hint);
      }, Math.max(ctaAt, 300));
    }

    if (boot) {
      mark("boot");
      figures.forEach(function (figure, index) {
        figure.classList.add("is-flipped", "is-settled", "is-labeled", "is-instant");
        labels[index].hidden = false;
        lines[index].classList.add("is-full");
      });
      ceremony.dataset.phase = "done";
      cta.hidden = false;
      mark("cta:show");
    } else if (reduce) {
      mark("reduced:start");
      reducedSequence();
    } else {
      mark("sequence:start");
      settleSequence();
    }

    return function cleanup() {
      disposed = true;
      timers.forEach(function (timer) {
        window.clearTimeout(timer);
      });
      timers = [];
    };
  }

  root.STAR_CEREMONY = {
    TIMINGS: {
      SHUFFLE_MS: SHUFFLE_MS,
      GATHER_MS: GATHER_MS,
      CUT_MS: CUT_MS,
      DRAW_MS: DRAW_MS,
      STOP_MS: STOP_MS,
      TURN_MS: TURN_MS,
      SETTLE_MS: SETTLE_MS,
      STAGGER_MS: STAGGER_MS,
      LABEL_DELAY_MS: LABEL_DELAY_MS
    },
    renderRitual: renderRitual,
    renderReveal: renderReveal
  };
})(typeof window !== "undefined" ? window : globalThis);
