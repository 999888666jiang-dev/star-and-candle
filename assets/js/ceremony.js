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

  /* 第五轮：真实切牌 + 双叠展开 + 点选 */
  var CUT_SETTLE_MS = 420;
  var SPREAD_MS = 520;
  var SELECT_MS = 220;
  var REBOUND_MS = 160;
  var CUT_DRAG_PX = 72;
  var CUT_DETENT_PX = 12;
  var CUT_MAX_DETENT = 6;
  var CUT_VERTICAL = 12;
  var CUT_TAP = 6;
  var CUT_MAX_ROT = 1.5;
  var FAN_STAGGER_MS = 28;
  var FAN_MAX_STAGGER = 6;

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
      cutSettle: reduce ? 120 : CUT_SETTLE_MS,
      spread: reduce ? 120 : SPREAD_MS,
      select: reduce ? 120 : SELECT_MS,
      rebound: reduce ? 80 : REBOUND_MS
    };
    var draft = core.readDraft();
    var spread = core.findSpread(draft.spreadId) || core.findSpread("three");
    var total = spread.cardCount;
    var planned = core.engine.draw(spread.id);
    var selected = [];
    var selectedBySlot = {};
    var phase = "idle";
    var timers = [];
    var timeline = [];
    var disposed = false;
    var fansBuilt = false;
    var fanCards = [];
    var fanRows = [];
    var fanMetric = null;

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

    function viewportSize() {
      var width = window.innerWidth;
      if (width <= 480) return { cardW: 116, cardH: 200, offset: 70, upper: 5, lower: 10, fan: 7, fanW: 68, fanStep: 44, fanH: 117, rowGap: 20 };
      if (width <= 768) return { cardW: 132, cardH: 227, offset: 78, upper: 5, lower: 10, fan: 9, fanW: 76, fanStep: 46, fanH: 131, rowGap: 24 };
      return { cardW: 150, cardH: 258, offset: 88, upper: 5, lower: 10, fan: 11, fanW: 84, fanStep: 52, fanH: 144, rowGap: 28 };
    }

    var metrics = viewportSize();

    var countLabel = el("p", { class: "micro ritual__count tabular", role: "status", "aria-live": "polite", text: copy.drawCount.replace("{count}", "0").replace("{total}", String(total)) });
    var guide = el("p", { class: "ritual__guide", text: copy.guide });
    var hint = el("p", { class: "micro ritual__hint", text: copy.leaveHint });
    var progress = el("ol", { class: "ceremony__steps", "aria-label": "仪式进度" });
    var stepLabels = [copy.progress[0], copy.progress[1], copy.progress[2]];
    var stepNodes = stepLabels.map(function (label, stepIndex) {
      var node = el("li", { class: "ceremony__step" }, el("span", { class: "ceremony__dot", "aria-hidden": "true" }), el("span", { class: "ceremony__step-label", text: label }));
      progress.append(node);
      return node;
    });

    var combinedStack = el("span", { class: "ritual__stack ritual__stack--combined", "aria-hidden": "true" });
    for (var index = 0; index < 12; index += 1) {
      combinedStack.append(el("span", { class: "ritual__back" }, core.cardBack({ className: "ritual__back-img", eager: index === 0 })));
    }

    function makePile(side, layerCount) {
      var pile = el("span", { class: "ritual__half ritual__half--" + side, "aria-hidden": "true" });
      for (var layerIndex = 0; layerIndex < layerCount; layerIndex += 1) {
        var layer = el("span", { class: "ritual__pile-card" }, core.cardBack({ className: "ritual__back-img", eager: layerIndex === 0 }));
        layer.style.setProperty("--layer", String(layerIndex));
        pile.append(layer);
      }
      pile.append(el("span", { class: "ritual__pile-label", text: side === "upper" ? copy.upperLabel : copy.lowerLabel }));
      return pile;
    }

    var upperHalf = makePile("upper", metrics.upper);
    var lowerHalf = makePile("lower", metrics.lower);
    var cutRail = el("div", { class: "ritual__cut-rail", "aria-hidden": "true" });
    var cutTicks = [];
    for (var cutTick = 0; cutTick < 6; cutTick += 1) {
      var cutMark = el("span", { class: "ritual__cut-tick" });
      cutRail.append(cutMark);
      cutTicks.push(cutMark);
    }
    var cutScene = el("div", { class: "ritual__cut-scene", "aria-hidden": "true" }, upperHalf, lowerHalf, cutRail);

    var deckButton = el(
      "button",
      { class: "ritual__deck", id: "ritual-deck", type: "button", "aria-label": copy.deckLabel },
      combinedStack,
      cutScene
    );
    var deckWrap = el("div", { class: "ritual__deck-wrap" }, deckButton);

    var fans = el("div", { class: "ritual__fans", role: "group", "aria-label": "展开的牌列" });
    fans.hidden = true;
    var trayCount = countLabel;
    var tray = el("div", { class: "ritual__tray", "aria-label": "已选牌" });
    var trayWrap = el("div", { class: "ritual__tray-wrap" }, trayCount, tray);
    trayWrap.hidden = true;

    var exitButton = el(
      "button",
      { class: "btn btn--ghost ceremony__exit", type: "button", on: { click: confirmExit } },
      core.icon("x", 16),
      copy.exit
    );
    var topBar = el("header", { class: "ceremony__bar" }, exitButton, el("p", { class: "ceremony__kicker", text: spread.nameZh + " · " + total + " 张" }));
    var cta = el("button", { class: "btn ritual-cta ritual__cta", type: "button", text: copy.shuffleCta, on: { click: onPrimary } });

    var cutDrag = {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      moved: false,
      cancelled: false,
      detent: 0,
      suppressClick: false
    };
    var cutReboundTimer = null;

    function setPhase(next) {
      phase = next;
      ceremony.dataset.phase = next;
      var activeIndex = next === "idle" || next === "shuffling" || next === "gathering" ? 0 : next === "cut-ready" || next === "cut-settling" || next === "cut-done" ? 1 : 2;
      stepNodes.forEach(function (node, stepIndex) {
        node.classList.toggle("is-active", stepIndex === activeIndex);
        node.classList.toggle("is-done", stepIndex < activeIndex);
        if (stepIndex === activeIndex) node.setAttribute("aria-current", "step");
        else node.removeAttribute("aria-current");
      });
    }

    function setCta(label, busy) {
      cta.textContent = label;
      if (busy) cta.setAttribute("aria-disabled", "true");
      else cta.removeAttribute("aria-disabled");
    }

    function updateCount() {
      countLabel.textContent = copy.drawCount.replace("{count}", String(selected.length)).replace("{total}", String(total));
    }

    function setDeckDisabled(value) {
      if (value) deckButton.setAttribute("aria-disabled", "true");
      else deckButton.removeAttribute("aria-disabled");
    }

    function startShuffle() {
      if (phase !== "idle") return;
      setPhase("shuffling");
      setDeckDisabled(true);
      setCta(copy.shuffling, true);
      ceremony.classList.add("is-shuffling");
      mark("shuffle:start");
      schedule(function () {
        ceremony.classList.remove("is-shuffling");
        ceremony.classList.add("is-gathering");
      }, timings.shuffle);
      schedule(function () {
        ceremony.classList.remove("is-gathering");
        setPhase("cut-ready");
        setDeckDisabled(false);
        setCta(copy.cutCta, false);
        guide.textContent = copy.cutHint;
        mark("shuffle:end");
        core.announce(copy.cutHint);
      }, timings.shuffle + timings.gather);
    }

    function resetCutVisual() {
      upperHalf.style.transition = "";
      upperHalf.style.transform = "";
      cutTicks.forEach(function (tick) { tick.classList.remove("is-lit"); });
      cutDrag.detent = 0;
      deckButton.classList.remove("is-pressed", "is-dragging");
    }

    function pulseCutDetent(count) {
      for (var tickIndex = 0; tickIndex < count; tickIndex += 1) {
        if (cutTicks[tickIndex]) cutTicks[tickIndex].classList.add("is-lit");
      }
      if (!reduce) vibrate(count >= 6 ? 10 : 8);
      mark("cut:detent", count);
    }

    function setCutFollow(dx) {
      if (reduce) return;
      var distance = Math.max(0, dx);
      var translate = distance * 0.92;
      var rotation = clamp(distance * 0.02, -CUT_MAX_ROT, CUT_MAX_ROT);
      upperHalf.style.transform = "translateX(" + translate + "px) rotate(" + rotation + "deg)";
    }

    function doCut() {
      if (phase !== "cut-ready") return;
      resetCutVisual();
      setPhase("cut-settling");
      setDeckDisabled(true);
      deckButton.tabIndex = -1;
      setCta(copy.cutSettling, true);
      guide.textContent = copy.cutSettling;
      cutTicks.forEach(function (tick) { tick.classList.add("is-lit"); });
      if (!reduce) vibrate(10);
      mark("cut:start");
      schedule(function () {
        setPhase("cut-done");
        setCta(copy.expandCta, false);
        guide.textContent = copy.cutState;
        mark("cut:end");
        core.announce(copy.cutAnnounce);
      }, timings.cutSettle);
    }

    function reboundCut() {
      if (phase !== "cut-ready") return;
      mark("cut:rebound");
      cutTicks.forEach(function (tick) { tick.classList.remove("is-lit"); });
      if (reduce) {
        upperHalf.style.transform = "";
        return;
      }
      upperHalf.style.transition = "transform " + timings.rebound + "ms var(--ease-out)";
      upperHalf.style.transform = "translateX(0) rotate(0deg)";
      if (cutReboundTimer) window.clearTimeout(cutReboundTimer);
      cutReboundTimer = window.setTimeout(function () {
        cutReboundTimer = null;
        upperHalf.style.transition = "";
        upperHalf.style.transform = "";
        cutTicks.forEach(function (tick) { tick.classList.remove("is-lit"); });
      }, timings.rebound);
    }

    function cancelCutDrag() {
      var pointerId = cutDrag.pointerId;
      cutDrag.active = false;
      cutDrag.pointerId = null;
      cutDrag.moved = false;
      cutDrag.cancelled = true;
      cutDrag.suppressClick = true;
      window.setTimeout(function () { cutDrag.suppressClick = false; }, 0);
      deckButton.classList.remove("is-pressed", "is-dragging");
      try {
        if (pointerId !== null) deckButton.releasePointerCapture(pointerId);
      } catch (error) {
        /* ignore */
      }
      resetCutVisual();
      mark("cut:cancel");
    }

    function setFanRoving(row, index) {
      fanCards.forEach(function (card) {
        card.tabIndex = -1;
      });
      var target = fanCards.filter(function (card) {
        return card.getAttribute("data-row") === row && Number(card.getAttribute("data-index")) === index;
      })[0];
      if (target && !target.classList.contains("is-picked")) {
        target.tabIndex = 0;
      }
    }

    function focusFan(row, index) {
      var target = fanCards.filter(function (card) {
        return card.getAttribute("data-row") === row && Number(card.getAttribute("data-index")) === index;
      })[0];
      if (!target || target.classList.contains("is-picked")) return false;
      setFanRoving(row, index);
      target.focus({ preventScroll: true });
      return true;
    }

    function nextFan(row, index, direction) {
      var key = row;
      var rowCards = fanCards.filter(function (card) { return card.getAttribute("data-row") === key; });
      var position = index;
      for (var step = 0; step < rowCards.length; step += 1) {
        position += direction;
        if (position < 0) position = rowCards.length - 1;
        if (position >= rowCards.length) position = 0;
        if (!rowCards[position].classList.contains("is-picked")) {
          focusFan(row, position);
          return;
        }
      }
    }

    function crossFan(row, index, direction) {
      var otherRow = row === "upper" ? "lower" : "upper";
      var other = fanCards.filter(function (card) { return card.getAttribute("data-row") === otherRow; });
      if (!other.length) return;
      var target = Math.min(index, other.length - 1);
      if (direction > 0) {
        for (var offset = 0; offset < other.length; offset += 1) {
          var candidate = (target + offset) % other.length;
          if (!other[candidate].classList.contains("is-picked")) {
            focusFan(otherRow, candidate);
            return;
          }
        }
      }
      focusFan(otherRow, target);
    }

    function flyToTray(source) {
      if (reduce) return;
      var sourceRect = source.getBoundingClientRect();
      var trayRect = tray.getBoundingClientRect();
      var flight = el("span", { class: "ritual__flight-card", "aria-hidden": "true" }, core.cardBack({ className: "ritual__back-img" }));
      flight.style.left = sourceRect.left + "px";
      flight.style.top = sourceRect.top + "px";
      flight.style.width = sourceRect.width + "px";
      flight.style.height = sourceRect.height + "px";
      document.body.append(flight);
      window.requestAnimationFrame(function () {
        flight.style.transform = "translate(" + (trayRect.left + trayRect.width / 2 - sourceRect.left - sourceRect.width / 2) + "px, " + (trayRect.top - sourceRect.top) + "px) scale(0.75)";
        flight.style.opacity = "0.2";
      });
      window.setTimeout(function () {
        if (flight.parentNode) flight.parentNode.removeChild(flight);
      }, timings.select + 30);
    }

    function updateSelectionState() {
      updateCount();
      var locked = selected.length >= total;
      tray.classList.toggle("is-locked", locked);
      Array.prototype.forEach.call(tray.querySelectorAll(".ritual__tray-card"), function (button) {
        if (locked) button.setAttribute("aria-disabled", "true");
        else button.removeAttribute("aria-disabled");
      });
      if (locked) {
        setPhase("ready");
        setCta(copy.finishCta, false);
        guide.textContent = copy.ready;
      } else if (phase === "selecting") {
        setCta(copy.remaining.replace("{count}", String(total - selected.length)), true);
      }
    }

    function pickSlot(card) {
      if (phase !== "selecting") return;
      if (selected.length >= total) return;
      var row = card.getAttribute("data-row");
      var index = Number(card.getAttribute("data-index"));
      var slotId = row + "-" + index;
      if (selectedBySlot[slotId]) return;
      selectedBySlot[slotId] = true;
      card.classList.add("is-picked");
      card.setAttribute("aria-disabled", "true");
      card.setAttribute("aria-label", copy.fanCardPicked.replace("{row}", row === "upper" ? copy.upperLabel : copy.lowerLabel).replace("{index}", String(index + 1)));
      card.tabIndex = -1;
      var rowLabel = row === "upper" ? copy.upperLabel : copy.lowerLabel;
      var trayButton = el(
        "button",
        { class: "ritual__tray-card", type: "button", "data-slot": slotId, "aria-label": copy.trayCardLabel.replace("{row}", rowLabel).replace("{index}", String(index + 1)) },
        core.cardBack({ className: "ritual__back-img" })
      );
      trayButton.addEventListener("click", function () { putBack(slotId); });
      tray.append(trayButton);
      window.requestAnimationFrame(function () { trayButton.classList.add("is-in"); });
      flyToTray(card);
      selected.push({ row: row, index: index, slotId: slotId });
      if (!reduce) vibrate(8);
      core.announce(copy.selectedAnnounce.replace("{count}", String(selected.length)).replace("{row}", rowLabel));
      updateSelectionState();
      nextFan(row, index, 1);
    }

    function putBack(slotId) {
      if (phase !== "selecting") return;
      var found = null;
      selected.forEach(function (entry) {
        if (entry.slotId === slotId) found = entry;
      });
      if (!found) return;
      selected = selected.filter(function (entry) { return entry.slotId !== slotId; });
      delete selectedBySlot[slotId];
      var trayButton = tray.querySelector('[data-slot="' + slotId + '"]');
      if (trayButton && trayButton.parentNode) trayButton.parentNode.removeChild(trayButton);
      var source = fanCards.filter(function (card) {
        return card.getAttribute("data-row") === found.row && Number(card.getAttribute("data-index")) === found.index;
      })[0];
      if (source) {
        source.classList.remove("is-picked");
        source.removeAttribute("aria-disabled");
        source.setAttribute("aria-label", copy.fanCardLabel.replace("{row}", found.row === "upper" ? copy.upperLabel : copy.lowerLabel).replace("{index}", String(found.index + 1)));
        source.tabIndex = 0;
        setFanRoving(found.row, found.index);
      }
      if (!reduce) vibrate(6);
      core.announce(copy.returnAnnounce.replace("{row}", found.row === "upper" ? copy.upperLabel : copy.lowerLabel).replace("{index}", String(found.index + 1)));
      updateSelectionState();
      if (source) source.focus({ preventScroll: true });
    }

    function buildFans() {
      if (fansBuilt) return;
      fansBuilt = true;
      var rowWidth = metrics.fanW + (metrics.fan - 1) * metrics.fanStep;
      fans.style.setProperty("--fan-card-w", metrics.fanW + "px");
      fans.style.setProperty("--fan-card-h", metrics.fanH + "px");
      fans.style.setProperty("--fan-row-gap", metrics.rowGap + "px");
      [["upper", copy.upperLabel, copy.upperGroup, -8], ["lower", copy.lowerLabel, copy.lowerGroup, 8]].forEach(function (config) {
        var rowKey = config[0];
        var rowLabel = config[1];
        var groupLabel = config[2];
        var startAngle = config[3];
        var row = el("div", { class: "ritual__fan-row", role: "group", "aria-label": groupLabel });
        var label = el("p", { class: "micro ritual__fan-label", text: rowLabel });
        var fan = el("div", { class: "ritual__fan" });
        fan.style.width = rowWidth + "px";
        fan.style.height = metrics.fanH + "px";
        for (var cardIndex = 0; cardIndex < metrics.fan; cardIndex += 1) {
          var angle = metrics.fan === 1 ? 0 : startAngle + (config[0] === "upper" ? 16 : -16) * (cardIndex / (metrics.fan - 1));
          var cardLabelText = copy.fanCardLabel.replace("{row}", rowLabel).replace("{index}", String(cardIndex + 1));
          var fanCard = el(
            "button",
            { class: "ritual__fan-card", type: "button", "data-row": rowKey, "data-index": String(cardIndex), "aria-label": cardLabelText },
            core.cardBack({ className: "ritual__back-img", eager: cardIndex < 2 })
          );
          fanCard.style.setProperty("--slot-x", (cardIndex * metrics.fanStep) + "px");
          fanCard.style.setProperty("--angle", angle + "deg");
          fanCard.style.transitionDelay = reduce ? "0ms" : Math.min(FAN_MAX_STAGGER, Math.floor(cardIndex / 2)) * FAN_STAGGER_MS + "ms";
          fanCard.tabIndex = cardIndex === 0 ? 0 : -1;
          fanCard.addEventListener("click", function (event) {
            event.stopPropagation();
            pickSlot(event.currentTarget);
          });
          fan.append(fanCard);
          fanCards.push(fanCard);
        }
        row.append(label, fan);
        fans.append(row);
        fanRows.push(row);
      });
    }

    function expand() {
      if (phase !== "cut-done") return;
      buildFans();
      setPhase("spreading");
      setCta(copy.expandCta, true);
      guide.textContent = copy.expandState;
      fans.hidden = false;
      trayWrap.hidden = false;
      deckWrap.hidden = true;
      window.requestAnimationFrame(function () {
        fans.classList.add("is-open");
      });
      mark("spread:start");
      schedule(function () {
        setPhase("selecting");
        setCta(copy.remaining.replace("{count}", String(total)), true);
        guide.textContent = copy.drawState;
        core.announce(copy.expandAnnounce);
        mark("spread:end");
      }, timings.spread);
    }

    function finish() {
      if (phase !== "ready" || selected.length !== total) return;
      var ceremonyData = {
        question: draft.question,
        topic: draft.topic || "other",
        spreadId: spread.id,
        cards: planned.cards,
        seed: planned.seed,
        createdAt: new Date().toISOString()
      };
      core.readCeremony();
      core.saveSession(core.session.ceremony, ceremonyData);
      mark("finish", selected.length);
      core.navigate("/reveal");
    }

    function onPrimary() {
      if (phase === "idle") startShuffle();
      else if (phase === "cut-ready") doCut();
      else if (phase === "cut-done") expand();
      else if (phase === "ready") finish();
    }

    function onDeckPointerDown(event) {
      if (phase !== "cut-ready") {
        if (phase === "idle" && !cutDrag.suppressClick) startShuffle();
        return;
      }
      if (event.pointerType === "mouse" && event.button !== 0) return;
      cutDrag.active = true;
      cutDrag.pointerId = event.pointerId;
      cutDrag.startX = event.clientX;
      cutDrag.startY = event.clientY;
      cutDrag.moved = false;
      cutDrag.cancelled = false;
      cutDrag.detent = 0;
      deckButton.classList.add("is-pressed");
      deckButton.classList.remove("is-dragging");
      resetCutVisual();
      cutTicks.forEach(function (tick) { tick.classList.remove("is-lit"); });
      try {
        deckButton.setPointerCapture(event.pointerId);
      } catch (error) {
        /* ignore */
      }
      mark("cut:press");
    }

    function onDeckPointerMove(event) {
      if (!cutDrag.active || event.pointerId !== cutDrag.pointerId) return;
      var dx = event.clientX - cutDrag.startX;
      var dy = event.clientY - cutDrag.startY;
      if (!cutDrag.moved) {
        if (Math.abs(dy) > CUT_VERTICAL && Math.abs(dy) > Math.abs(dx)) {
          cancelCutDrag();
          return;
        }
        if (Math.abs(dx) <= CUT_TAP) return;
        cutDrag.moved = true;
        deckButton.classList.add("is-dragging");
      }
      if (dx < 0) dx = 0;
      var detent = Math.min(CUT_MAX_DETENT, Math.floor(dx / CUT_DETENT_PX));
      if (detent > cutDrag.detent) {
        while (cutDrag.detent < detent) {
          cutDrag.detent += 1;
          pulseCutDetent(cutDrag.detent);
        }
      }
      setCutFollow(dx);
      event.preventDefault();
    }

    function onDeckPointerUp(event) {
      if (!cutDrag.active || event.pointerId !== cutDrag.pointerId) return;
      var dx = event.clientX - cutDrag.startX;
      var dy = event.clientY - cutDrag.startY;
      var cancelled = cutDrag.cancelled;
      var moved = cutDrag.moved;
      try {
        deckButton.releasePointerCapture(event.pointerId);
      } catch (error) {
        /* ignore */
      }
      cutDrag.active = false;
      cutDrag.pointerId = null;
      deckButton.classList.remove("is-pressed", "is-dragging");
      cutDrag.suppressClick = true;
      window.setTimeout(function () { cutDrag.suppressClick = false; }, 0);
      if (cancelled) {
        resetCutVisual();
        return;
      }
      if (phase !== "cut-ready") return;
      if ((!moved && Math.abs(dx) <= CUT_TAP) || dx >= CUT_DRAG_PX) {
        doCut();
      } else {
        reboundCut();
      }
      mark("cut:up", Math.round(dx));
    }

    function onDeckPointerCancel() {
      if (!cutDrag.active) return;
      cancelCutDrag();
      cutDrag.suppressClick = true;
      window.setTimeout(function () { cutDrag.suppressClick = false; }, 0);
    }

    function onDeckKeyDown(event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (phase !== "cut-ready" && phase !== "idle") return;
      event.preventDefault();
      if (phase === "idle") startShuffle();
      else doCut();
      if (!event.repeat) mark("cut:keyboard");
    }

    function onDeckClick() {
      if (cutDrag.suppressClick) {
        cutDrag.suppressClick = false;
        return;
      }
      if (phase === "idle") startShuffle();
      else if (phase === "cut-ready") doCut();
    }

    deckButton.addEventListener("pointerdown", onDeckPointerDown);
    deckButton.addEventListener("pointermove", onDeckPointerMove);
    deckButton.addEventListener("pointerup", onDeckPointerUp);
    deckButton.addEventListener("pointercancel", onDeckPointerCancel);
    deckButton.addEventListener("keydown", onDeckKeyDown);
    deckButton.addEventListener("click", onDeckClick);
    deckButton.addEventListener("lostpointercapture", function () {
      if (cutDrag.active) cancelCutDrag();
    });

    fans.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      var current = event.target.closest ? event.target.closest(".ritual__fan-card") : null;
      if (!current) return;
      event.preventDefault();
      var row = current.getAttribute("data-row");
      var index = Number(current.getAttribute("data-index"));
      if (event.key === "ArrowLeft") nextFan(row, index, -1);
      else if (event.key === "ArrowRight") nextFan(row, index, 1);
      else if (event.key === "ArrowUp") crossFan(row, index, -1);
      else crossFan(row, index, 1);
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
      { class: "ceremony ritual", "data-phase": "idle", "data-fan": String(metrics.fan) },
      topBar,
      el("div", { class: "ritual__stage" }, deckWrap, fans, trayWrap, guide, progress, cta, hint)
    );
    if (reduce) ceremony.classList.add("is-reduce");
    ceremony.style.setProperty("--ritual-cut-offset", metrics.offset + "px");
    ceremony.style.setProperty("--ritual-card-w", metrics.cardW + "px");
    ceremony.style.setProperty("--ritual-card-h", metrics.cardH + "px");

    host.append(ceremony);
    setPhase("idle");
    updateCount();
    mark("render");
    window.requestAnimationFrame(function () {
      ceremony.classList.add("is-ready");
    });
    if (cta) {
      schedule(function () {
        if (document.activeElement === document.body) cta.focus({ preventScroll: true });
      }, 60);
    }

    return function cleanup() {
      disposed = true;
      cutDrag.active = false;
      if (cutReboundTimer) window.clearTimeout(cutReboundTimer);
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
      var back = core.cardBack({ className: "reveal-card__back" });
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
