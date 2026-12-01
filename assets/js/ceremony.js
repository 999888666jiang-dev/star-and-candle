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

  /* 齿轮抽牌参数（第三轮 P0；遵循交互增补 §A，不新增 token） */
  var ARM_MS = 100;
  var TAP_MAX = 6;
  var VERTICAL_CANCEL = 12;
  var DETENT_PX = 64;
  var DECK_FOLLOW = 0.86;
  var DECK_MAX_SHIFT = 56;
  var DECK_ROTATION = 0.09;
  var DECK_MAX_ROT = 14;
  var PRESS_SCALE = 0.99;
  var DETENT_NUDGE_X = 4;
  var DETENT_NUDGE_ROT = 1.2;
  var DETENT_NUDGE_MS = 80;
  var SNAP_BACK_MS = 160;
  var CARD_FLIGHT_MS = 160;
  var CARD_STAGGER_MS = 80;

  function vibrate(pattern) {
    if (typeof navigator.vibrate !== "function") return;
    try {
      navigator.vibrate(pattern);
    } catch (error) {
      /* 不支持震动时静默 */
    }
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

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
    var rail = el("div", { class: "ritual__rail", "aria-hidden": "true" });
    var railTicks = [];
    for (var tickIndex = 0; tickIndex < total; tickIndex += 1) {
      var tick = el("span", { class: "ritual__rail-tick" });
      rail.append(tick);
      railTicks.push(tick);
    }
    var deckButton = el(
      "button",
      { class: "ritual__deck", id: "ritual-deck", type: "button", "aria-label": copy.deckLabel + "，当前 0/" + total },
      stack
    );
    var deckWrap = el("div", { class: "ritual__deck-wrap" }, deckButton, rail, drawnRow, countLabel);

    var exitButton = el(
      "button",
      { class: "btn btn--ghost ceremony__exit", type: "button", on: { click: confirmExit } },
      core.icon("x", 16),
      copy.exit
    );
    var topBar = el("header", { class: "ceremony__bar" }, exitButton, el("p", { class: "ceremony__kicker", text: spread.nameZh + " · " + total + " 张" }));

    var cta = el("button", { class: "btn ritual-cta ritual__cta", type: "button", text: copy.shuffleCta, on: { click: onPrimary } });

    /* ---- 齿轮手势状态 ---- */
    var drag = {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      anchorX: 0,
      moved: false,
      cancelled: false,
      visualX: 0,
      visualRot: 0,
      baseX: 0,
      baseRot: 0,
      detentX: 0,
      detentRot: 0,
      armTimer: null,
      nudgeTimer: null,
      settleTimer: null,
      suppressClick: false
    };

    function setDeckVisual(x, rot, scale) {
      drag.visualX = x;
      drag.visualRot = rot;
      deckButton.dataset.dragX = String(Math.round(x));
      deckButton.dataset.dragRot = String(Math.round(rot * 10) / 10);
      if (reduce) {
        deckButton.style.transform = "";
        return;
      }
      deckButton.style.transform = "translateX(" + Math.round(x) + "px) rotate(" + (Math.round(rot * 10) / 10) + "deg)" + (scale ? " scale(" + scale + ")" : "");
    }

    function resetDeckVisual() {
      drag.detentX = 0;
      drag.detentRot = 0;
      drag.baseX = 0;
      drag.baseRot = 0;
      deckButton.classList.remove("is-detent");
      setDeckVisual(0, 0, 1);
    }

    function stopArmTimer() {
      if (drag.armTimer) {
        window.clearTimeout(drag.armTimer);
        drag.armTimer = null;
      }
    }

    function stopNudge() {
      if (drag.nudgeTimer) {
        window.clearTimeout(drag.nudgeTimer);
        drag.nudgeTimer = null;
      }
    }

    function clearDrag() {
      drag.active = false;
      drag.pointerId = null;
      drag.moved = false;
      drag.cancelled = false;
      stopArmTimer();
      stopNudge();
      deckButton.classList.remove("is-pressed", "is-armed", "is-dragging");
      if (drag.settleTimer) {
        window.clearTimeout(drag.settleTimer);
        drag.settleTimer = null;
      }
    }

    function settle(onDone) {
      deckButton.classList.remove("is-dragging", "is-pressed", "is-armed", "is-detent");
      drag.detentX = 0;
      drag.detentRot = 0;
      stopArmTimer();
      stopNudge();
      if (reduce) {
        resetDeckVisual();
        if (onDone) onDone();
        return;
      }
      deckButton.classList.add("is-settling");
      setDeckVisual(0, 0, 1);
      mark("gear:settle");
      drag.settleTimer = window.setTimeout(function () {
        drag.settleTimer = null;
        deckButton.classList.remove("is-settling");
        if (!disposed && onDone) onDone();
      }, SNAP_BACK_MS);
    }

    function pulseRail(count, direction) {
      var lit = railTicks[count - 1];
      if (lit) {
        lit.classList.add("is-lit");
        lit.classList.add("is-pop");
        window.setTimeout(function () {
          lit.classList.remove("is-pop");
        }, 160);
      }
      rail.dataset.lit = String(count);
      if (!reduce) {
        /* 过档顿挫：牌堆 4px / 1.2° 顿一下（80ms），顶牌同时探出 6px */
        drag.detentX = (direction || 1) * DETENT_NUDGE_X;
        drag.detentRot = (direction || 1) * DETENT_NUDGE_ROT;
        deckButton.classList.add("is-detent");
        setDeckVisual(drag.baseX + drag.detentX, drag.baseRot + drag.detentRot, PRESS_SCALE);
        stopNudge();
        drag.nudgeTimer = window.setTimeout(function () {
          drag.nudgeTimer = null;
          drag.detentX = 0;
          drag.detentRot = 0;
          deckButton.classList.remove("is-detent");
          if (!disposed && drag.active) setDeckVisual(drag.baseX, drag.baseRot, PRESS_SCALE);
          else resetDeckVisual();
        }, DETENT_NUDGE_MS);
      }
      if (!reduce) vibrate(8);
      mark("gear:detent", count);
    }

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
      deckButton.setAttribute("aria-label", copy.deckLabel + "，当前 " + drawnCount + "/" + total);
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

    function drawOne() {
      if (phase !== "drawing" || drawnCount >= total) return false;
      var plannedCard = planned.cards[drawnCount];
      var card = core.resolveCard(plannedCard.cardId);
      var item = el("span", { class: "ritual__drawn-card" }, core.cardBack({ className: "ritual__drawn-back", eager: true }));
      if (!reduce) {
        item.style.transitionDelay = Math.min(240, drawnCount * CARD_STAGGER_MS) + "ms";
      }
      drawnRow.append(item);
      window.requestAnimationFrame(function () {
        item.classList.add("is-in");
      });
      drawnCount += 1;
      updateCount();
      mark("draw", drawnCount);
      ceremony.classList.add("is-drawing");
      core.announce("已抽第 " + drawnCount + " 张。" + copy.drawnAnnounce.replace("{card}", card ? card.nameZh : "").replace("{orientation}", core.orientationLabel(plannedCard.orientation)));
      if (drawnCount === total) {
        setPhase("ready");
        setCta(copy.finishCta, false);
        setDrawnDisabled(true);
        guide.textContent = copy.ready;
        resetDeckVisual();
        if (!reduce) vibrate([12, 40, 12]);
        mark("draw:done");
      } else {
        setCta(copy.drawCta, false);
      }
      return true;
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
      else if (phase === "drawing") drawOne();
      else if (phase === "ready") finish();
    }

    function cancelDrag() {
      drag.cancelled = true;
      drag.active = false;
      deckButton.classList.remove("is-pressed", "is-armed", "is-dragging", "is-detent");
      stopArmTimer();
      resetDeckVisual();
      mark("gear:cancel");
    }

    function onPointerDown(event) {
      if (phase !== "drawing" || drawnCount >= total) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      drag.active = true;
      drag.pointerId = event.pointerId;
      drag.startX = event.clientX;
      drag.startY = event.clientY;
      drag.anchorX = event.clientX;
      drag.moved = false;
      drag.cancelled = false;
      drag.suppressClick = true;
      drag.baseX = 0;
      drag.baseRot = 0;
      drag.detentX = 0;
      drag.detentRot = 0;
      deckButton.classList.remove("is-detent");
      setDeckVisual(0, 0, PRESS_SCALE);
      deckButton.classList.add("is-pressed");
      mark("gear:press");
      try {
        deckButton.setPointerCapture(event.pointerId);
      } catch (error) {
        /* 某些浏览器不支持 capture，不影响点击/键盘路径 */
      }
      stopArmTimer();
      drag.armTimer = window.setTimeout(function () {
        drag.armTimer = null;
        if (drag.active) deckButton.classList.add("is-armed");
      }, ARM_MS);
    }

    function onPointerMove(event) {
      if (!drag.active || event.pointerId !== drag.pointerId || drag.cancelled) return;
      var dxTotal = event.clientX - drag.startX;
      var dyTotal = event.clientY - drag.startY;
      if (!drag.moved) {
        if (Math.abs(dyTotal) > VERTICAL_CANCEL && Math.abs(dyTotal) > Math.abs(dxTotal)) {
          cancelDrag();
          return;
        }
        if (Math.abs(dxTotal) <= TAP_MAX) return;
        drag.moved = true;
        deckButton.classList.add("is-dragging");
        mark("gear:drag");
      }
      var dx = event.clientX - drag.anchorX;
      while (Math.abs(dx) >= DETENT_PX && phase === "drawing" && drawnCount < total) {
        var direction = dx > 0 ? 1 : -1;
        drag.anchorX += direction * DETENT_PX;
        dx -= direction * DETENT_PX;
        if (!drawOne()) break;
        pulseRail(drawnCount, direction);
      }
      if (phase !== "drawing") {
        resetDeckVisual();
        event.preventDefault();
        return;
      }
      drag.baseX = clamp(dx * DECK_FOLLOW, -DECK_MAX_SHIFT, DECK_MAX_SHIFT);
      drag.baseRot = clamp(dx * DECK_ROTATION, -DECK_MAX_ROT, DECK_MAX_ROT);
      setDeckVisual(drag.baseX + drag.detentX, drag.baseRot + drag.detentRot, PRESS_SCALE);
      event.preventDefault();
    }

    function onPointerUp(event) {
      if (!drag.active || event.pointerId !== drag.pointerId) return;
      var dxTotal = event.clientX - drag.startX;
      var dyTotal = event.clientY - drag.startY;
      var cancelled = drag.cancelled;
      var moved = drag.moved;
      drag.active = false;
      try {
        deckButton.releasePointerCapture(event.pointerId);
      } catch (error) {
        /* 忽略 */
      }
      var tapDrawn = false;
      if (!cancelled && !moved && Math.abs(dxTotal) <= TAP_MAX && Math.abs(dyTotal) <= VERTICAL_CANCEL) {
        tapDrawn = drawOne();
      }
      drag.suppressClick = true;
      window.setTimeout(function () {
        drag.suppressClick = false;
      }, 0);
      settle();
      mark("gear:up");
      if (tapDrawn) mark("gear:tap");
    }

    function onPointerCancel() {
      if (!drag.active) return;
      cancelDrag();
      clearDrag();
      resetDeckVisual();
    }

    deckButton.addEventListener("pointerdown", onPointerDown);
    deckButton.addEventListener("pointermove", onPointerMove);
    deckButton.addEventListener("pointerup", onPointerUp);
    deckButton.addEventListener("pointercancel", onPointerCancel);
    deckButton.addEventListener("lostpointercapture", function () {
      if (drag.active) {
        cancelDrag();
        clearDrag();
        resetDeckVisual();
      }
    });

    deckButton.addEventListener("keydown", function (event) {
      if (event.key === "ArrowRight" && phase === "drawing" && drawnCount < total) {
        event.preventDefault();
        drawOne();
      } else if ((event.key === "Enter" || event.key === " ") && phase === "drawing" && drawnCount < total) {
        /* 键盘等价路径：明确处理 Enter / Space，避免不同浏览器的原生 click 差异 */
        event.preventDefault();
        drawOne();
      }
    });

    deckButton.addEventListener("click", function (event) {
      if (drag.suppressClick) {
        drag.suppressClick = false;
        return;
      }
      if (phase === "idle") startShuffle();
      else if (phase === "cutting") doCut();
      else if (phase === "drawing" && event.detail === 0 && drawnCount < total) drawOne();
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
      clearDrag();
      if (drag.settleTimer) window.clearTimeout(drag.settleTimer);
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
    var peekables = [];
    var peekBound = [];

    resolved.forEach(function (item, index) {
      var alt = item.card.nameZh + " · " + core.orientationLabel(item.drawn.orientation);
      var note = null;
      if (reading && Array.isArray(reading.cardNotes)) {
        note = reading.cardNotes.filter(function (entry) { return entry.cardId === item.card.id; })[0] || null;
        if (!note && item.drawn.position) {
          note = reading.cardNotes.filter(function (entry) { return entry.positionKey === item.drawn.position.key; })[0] || null;
        }
      }
      peekables.push({
        cardId: item.card.id,
        orientation: item.drawn.orientation,
        positionLabel: item.drawn.position ? item.drawn.position.label : "",
        noteText: note ? note.text : ""
      });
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

    function enableCardPeek(index) {
      if (peekBound[index]) return;
      var figure = figures[index];
      var payload = peekables[index];
      if (!figure || !payload) return;
      peekBound[index] = true;
      figure.setAttribute("tabindex", "0");
      figure.setAttribute("role", "button");
      figure.setAttribute("aria-label", resolved[index].card.nameZh + " · " + core.orientationLabel(resolved[index].drawn.orientation) + "，打开牌面检视");
      core.bindCardPeek(figure, payload);
    }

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
        enableCardPeek(index);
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
          enableCardPeek(index);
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
          enableCardPeek(index);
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
        enableCardPeek(index);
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
