/* 星烛 · HoloCard（原生 WebGL2 / CSS 3D，无 React、无构建、无 CDN）
 *
 * 参考 React Bits HoloCard 的 shader / 交互语义，移植为原生组件：
 *  - WebGL2 fragment shader（8 套 foil preset）、pointer tilt/light、idle drift；
 *  - edge sparkle / glare / shadow / spring flip；
 *  - requestAnimationFrame + ResizeObserver + IntersectionObserver + visibilitychange；
 *  - DPR 上限 2；不可见暂停；destroy 释放 GL；
 *  - WebGL2 不可用 / window.STAR_HOLO_FORCE_FALLBACK 时回退静态正面 + 背面 CSS 3D 翻转；
 *  - prefers-reduced-motion：无 tilt/drift，保留静态卡面与翻转。
 *
 * 对外：window.STAR_HOLO.create(host, options) -> handle
 *   { destroy, flip, isFlipped, isReady, isFallback, element, canvas, samplePixel }
 */
(function (root) {
  "use strict";

  var PRESETS = ["bursts", "stars", "shards", "cosmos", "rainbow", "swirl", "glitter", "gold"];
  var PERSPECTIVE = 1100;
  var CARD_RATIO = "1 / 1.72";
  /* 设计第四轮定稿：正常背面统一使用新「星门」卡背；
     旧 card-back.svg / card-back.png 只作加载失败兜底。
     新卡背到位后不需要再改这里。 */
  var BACK_IMAGE = "assets/card-back-holo.svg";
  var BACK_FALLBACK_PNG = "assets/card-back-holo.png";
  var BACK_FALLBACK_LEGACY = "assets/card-back.svg";
  /* 打开入场：一次光扫（不循环），静止后只在指针/按住时显示箔光 */
  var INTRO_MS = 1600;
  var HOLD_MS = 160;
  var MOVE_CANCEL = 6;
  var SETTLE_MS = 260;
  var HOLD_SWEEP_MS = 1200;
  var ACTIVE_BOOST = 2.2;
  var INTRO_BOOST = 2.2;
  var DEFAULTS = {
    image: "",
    backImage: BACK_IMAGE,
    alt: "",
    preset: "gold",
    foilColor: "#c9a46b",
    intensity: 0.24,
    scale: 0.9,
    edgeSparkle: 0.15,
    frame: 0,
    glare: 0.2,
    tiltMax: 8,
    hoverScale: 1.015,
    radius: 12,
    idle: false,
    shadow: false,
    hintFront: "移动指针看箔光 · 轻点翻面",
    hintBack: "轻点回到正面",
    flipDuration: 520,
    ratio: CARD_RATIO
  };

  var VERTEX = "#version 300 es\nin vec2 position;\nvoid main() {\n  gl_Position = vec4(position, 0.0, 1.0);\n}\n";
  var FRAGMENT = "#version 300 es\nprecision highp float;\n\nuniform sampler2D uArt;\nuniform vec2 uSize;\nuniform float uAspect;\nuniform vec2 uTilt;\nuniform vec2 uLight;\nuniform float uDistance;\nuniform int uPreset;\nuniform float uIntensity;\nuniform float uScale;\nuniform float uEdge;\nuniform float uFrame;\nuniform float uRadius;\nuniform float uGlare;\nuniform vec3 uFoil;\nuniform float uReady;\n\nout vec4 outColor;\n\nconst float TAU = 6.28318530718;\n\nstruct Foil {\n  float mask;\n  float angle;\n  float jitter;\n  vec2 facet;\n};\n\nfloat hash(vec2 p) {\n  p = fract(p * vec2(234.34, 435.345));\n  p += dot(p, p + 34.23);\n  return fract(p.x * p.y);\n}\n\nvec2 hash2(vec2 p) {\n  return vec2(hash(p), hash(p + 17.31));\n}\n\nvec3 hue(float t) {\n  t = abs(fract(t * 0.5) * 2.0 - 1.0);\n  vec3 c = mix(vec3(0.1, 0.25, 1.0), vec3(0.0, 0.85, 1.0), smoothstep(0.0, 0.25, t));\n  c = mix(c, vec3(0.25, 1.0, 0.2), smoothstep(0.25, 0.45, t));\n  c = mix(c, vec3(1.0, 0.92, 0.05), smoothstep(0.45, 0.65, t));\n  c = mix(c, vec3(1.0, 0.45, 0.05), smoothstep(0.65, 0.85, t));\n  return mix(c, vec3(0.95, 0.12, 0.3), smoothstep(0.85, 1.0, t));\n}\n\nFoil bursts(vec2 p) {\n  vec2 q = mat2(0.7071068, 0.7071068, -0.7071068, 0.7071068) * (p - vec2(0.5, 0.5 * uAspect)) / (0.283 / uScale);\n  vec2 d = fract(q) - 0.5;\n  float u = length(d) / 0.49;\n  float angle = atan(d.y, d.x);\n  if (u < 0.12) {\n    float ring = min(floor(u / 0.045 + 0.5), 2.0);\n    float count = max(1.0, ring * 6.0);\n    float spot = (floor(angle / TAU * count) + 0.5) / count * TAU;\n    vec2 dot = vec2(cos(spot), sin(spot)) * ring * 0.045;\n    float m = smoothstep(0.024, 0.012, length(d / 0.49 - dot));\n    return Foil(m, angle, 0.5, vec2(0.0));\n  }\n  bool inner = u < 0.66;\n  float slot = angle / TAU * (inner ? 56.0 : 72.0);\n  bool shifted = mod(floor(slot), 2.0) > 0.5;\n  vec2 band = inner ? (shifted ? vec2(0.45, 0.61) : vec2(0.33, 0.49)) : (shifted ? vec2(0.84, 0.99) : vec2(0.7, 0.85));\n  float across = abs(u - (band.x + band.y) * 0.5) / ((band.y - band.x) * 0.5);\n  float along = abs(fract(slot) - 0.5) * 2.0;\n  float width = inner ? 0.72 : 0.6;\n  float m = smoothstep(1.0, 0.78, across) * smoothstep(width, width - 0.2, along);\n  return Foil(m, angle, 0.5, vec2(0.0));\n}\n\nFoil stars(vec2 p) {\n  Foil best = Foil(0.0, 0.0, 0.0, vec2(0.0));\n  vec2 g = p / (0.08 / uScale);\n  vec2 base = floor(g);\n  for (int j = -1; j <= 1; j++) {\n    for (int i = -1; i <= 1; i++) {\n      vec2 id = base + vec2(float(i), float(j));\n      float pick = hash(id + 1.3);\n      vec2 d = g - (id + 0.5 + (hash2(id) - 0.5) * 0.55);\n      float m = smoothstep(0.07, 0.035, length(d));\n      if (pick < 0.62) {\n        float size = mix(0.16, 0.5, pow(hash(id + 9.0), 1.8));\n        float sector = TAU / (pick < 0.3 ? 4.0 : 5.0);\n        float k = abs(fract((atan(d.y, d.x) + hash(id + 4.0) * TAU) / sector) - 0.5) * 2.0;\n        float edge = size * mix(1.0, 0.36, pow(k, 0.6));\n        m = smoothstep(edge, edge * 0.8, length(d));\n      }\n      if (m > best.mask) best = Foil(m, hash(id + 6.0) * TAU, hash(id + 8.0), (hash2(id + 2.0) - 0.5) * 0.6);\n    }\n  }\n  return best;\n}\n\nFoil shards(vec2 p) {\n  vec2 g = p * 19.0 * uScale;\n  vec2 base = floor(g);\n  float best = 9.0;\n  float second = 9.0;\n  vec2 id = base;\n  for (int j = -1; j <= 1; j++) {\n    for (int i = -1; i <= 1; i++) {\n      vec2 cell = base + vec2(float(i), float(j));\n      float d = length(cell + 0.08 + hash2(cell) * 0.84 - g);\n      if (d < best) {\n        second = best;\n        best = d;\n        id = cell;\n      } else if (d < second) {\n        second = d;\n      }\n    }\n  }\n  float crack = smoothstep(0.015, 0.07, second - best);\n  float shine = 0.25 + 0.75 * pow(hash(id + 7.7), 2.0);\n  return Foil((0.2 + 0.8 * crack) * shine, hash(id + 3.17) * TAU, hash(id + 11.73), (hash2(id + 5.0) - 0.5) * 0.5);\n}\n\nFoil cosmos(vec2 p) {\n  Foil best = Foil(0.0, 0.0, 0.0, vec2(0.0));\n  vec2 g = p / (0.16 / uScale);\n  vec2 base = floor(g);\n  for (int j = -1; j <= 1; j++) {\n    for (int i = -1; i <= 1; i++) {\n      vec2 id = base + vec2(float(i), float(j));\n      vec2 d = g - (id + 0.5 + (hash2(id) - 0.5) * 0.7);\n      float size = mix(0.16, 0.52, hash(id + 2.0));\n      float r = length(d);\n      float m = max(smoothstep(0.05, 0.0, abs(r - size)), smoothstep(size, size - 0.04, r) * 0.22);\n      if (m > best.mask) best = Foil(m, hash(id + 6.0) * TAU + atan(d.y, d.x) * 0.5, hash(id + 1.0), (hash2(id + 4.0) - 0.5) * 0.5);\n    }\n  }\n  vec2 fine = p / (0.035 / uScale);\n  vec2 cell = floor(fine);\n  float dots = smoothstep(0.2, 0.1, length(fine - cell - 0.5 - (hash2(cell + 9.0) - 0.5) * 0.6)) * step(0.55, hash(cell + 2.0));\n  if (dots > best.mask) best = Foil(dots, hash(cell) * TAU, hash(cell + 3.0), (hash2(cell + 7.0) - 0.5) * 0.6);\n  return best;\n}\n\nFoil rainbow(vec2 p) {\n  return Foil(0.86 + 0.14 * hash(floor(p * 700.0 * uScale)), 0.2, 0.5, vec2(0.0));\n}\n\nFoil swirl(vec2 p) {\n  vec2 d = p - vec2(0.5, 0.42 * uAspect);\n  float angle = atan(d.y, d.x);\n  float rays = 0.55 + 0.45 * smoothstep(0.3, 0.7, abs(fract(angle / TAU * 60.0 * uScale) - 0.5) * 2.0);\n  return Foil(rays, angle, length(d), vec2(0.0));\n}\n\nFoil glitter(vec2 p) {\n  vec2 g = p * 72.0 * uScale;\n  vec2 cell = floor(g);\n  float size = mix(0.18, 0.4, hash(cell + 3.0));\n  float m = smoothstep(size, size * 0.55, length(fract(g) - 0.5 - (hash2(cell) - 0.5) * 0.5)) * step(0.25, hash(cell + 5.0));\n  return Foil(m, hash(cell + 7.0) * TAU, hash(cell + 9.0), (hash2(cell + 11.0) - 0.5) * 0.9);\n}\n\nFoil gold(vec2 p) {\n  Foil flake = glitter(p * 0.8);\n  if (flake.mask > 0.5) return flake;\n  float etch = 0.55 + 0.45 * smoothstep(0.2, 0.8, abs(fract((p.x * 0.6 + p.y) * 140.0 * uScale) - 0.5) * 2.0);\n  return Foil(etch, 0.9, 0.4, vec2(0.0));\n}\n\nvec3 sparkles(vec2 p, vec3 halfway, vec2 sweep, float awake) {\n  vec2 g = p * 62.0;\n  vec2 cell = floor(g);\n  vec2 d = fract(g) - 0.5 - (hash2(cell) - 0.5) * 0.36;\n  float spin = hash(cell + 3.0) * TAU;\n  d = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * d;\n  vec2 a = abs(d);\n  float hexagon = max(a.x * 0.866 + a.y * 0.5, a.y);\n  float size = mix(0.22, 0.38, hash(cell + 2.0));\n  float piece = smoothstep(size, size - 0.07, hexagon) * step(0.42, hash(cell + 4.0));\n  vec3 facet = normalize(vec3((hash2(cell + 6.0) - 0.5) * 0.9, 1.0));\n  float flash = pow(max(dot(facet, halfway), 0.0), 6.0);\n  vec3 tint = hue(dot(sweep, vec2(cos(spin), sin(spin))) * 1.2 + dot(sweep, vec2(0.8, 0.6)) * 0.8 + hash(cell + 8.0) * 0.5);\n  vec3 color = piece * tint * (0.3 + 1.6 * flash) * awake;\n  vec2 fine = p * 210.0;\n  vec2 speckCell = floor(fine);\n  float speck = smoothstep(0.24, 0.0, length(fract(fine) - 0.5 - (hash2(speckCell) - 0.5) * 0.5)) * step(0.72, hash(speckCell + 1.0));\n  float speckFlash = pow(max(dot(normalize(vec3((hash2(speckCell + 2.0) - 0.5) * 0.9, 1.0)), halfway), 0.0), 10.0);\n  return color + vec3(1.2) * speck * speckFlash * (1.0 - piece);\n}\n\nvoid main() {\n  vec2 uv = vec2(gl_FragCoord.x / uSize.x, 1.0 - gl_FragCoord.y / uSize.y);\n  vec2 p = vec2(uv.x, uv.y * uAspect);\n  vec2 center = vec2(0.5, 0.5 * uAspect);\n  vec2 q = abs(p - center) - center + uRadius;\n  float outside = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;\n  float pixel = 1.0 / uSize.x;\n  float alpha = clamp(0.5 - outside / pixel, 0.0, 1.0);\n  vec4 sampled = texture(uArt, uv);\n  if (uReady > 0.5) alpha *= sampled.a;\n  if (alpha <= 0.0) {\n    outColor = vec4(0.0);\n    return;\n  }\n  vec3 art = uReady > 0.5 ? pow(sampled.rgb, vec3(2.2)) : vec3(0.12);\n\n  mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cos(uTilt.x), sin(uTilt.x), 0.0, -sin(uTilt.x), cos(uTilt.x));\n  mat3 ry = mat3(cos(uTilt.y), 0.0, -sin(uTilt.y), 0.0, 1.0, 0.0, sin(uTilt.y), 0.0, cos(uTilt.y));\n  mat3 turn = rx * ry;\n  vec3 world = turn * vec3(p - center, 0.0);\n  vec3 view = normalize(transpose(turn) * (vec3(0.0, 0.0, uDistance) - world));\n  vec3 lamp = vec3((uLight - 0.5) * vec2(1.1, 1.1 * uAspect), 0.9);\n  vec3 light = normalize(transpose(turn) * (lamp - world));\n  vec3 halfway = normalize(light + view);\n  vec2 sweep = light.xy + view.xy;\n  float sheen = pow(max(halfway.z, 0.0), 10.0);\n  float shine = pow(max(halfway.z, 0.0), 80.0);\n  float frame = 1.0 - smoothstep(uFrame - pixel, uFrame + pixel, -outside);\n\n  Foil f;\n  if (uPreset == 0) f = bursts(p);\n  else if (uPreset == 1) f = stars(p);\n  else if (uPreset == 2) f = shards(p);\n  else if (uPreset == 3) f = cosmos(p);\n  else if (uPreset == 4) f = rainbow(p);\n  else if (uPreset == 5) f = swirl(p);\n  else if (uPreset == 6) f = glitter(p);\n  else f = gold(p);\n\n  vec3 metal = uPreset == 7 ? vec3(1.0, 0.74, 0.38) * dot(uFoil, vec3(0.3333)) * 1.15 : uFoil;\n  vec4 look = uPreset == 0 ? vec4(0.25, 1.9, 0.12, 1.0)\n    : uPreset == 1 ? vec4(0.6, 1.4, 0.3, 1.0)\n    : uPreset == 2 ? vec4(0.9, 0.9, 0.6, 0.5)\n    : uPreset == 3 ? vec4(0.7, 1.2, 0.35, 0.85)\n    : uPreset == 4 ? vec4(0.0, 2.2, 0.0, 0.45)\n    : uPreset == 5 ? vec4(1.6, 0.3, 0.0, 0.4)\n    : uPreset == 6 ? vec4(0.9, 1.0, 0.6, 1.0)\n    : vec4(0.3, 1.0, 0.2, 0.95);\n  vec2 dir = vec2(cos(f.angle), sin(f.angle));\n  float phase = dot(sweep, dir) * look.x + dot(sweep, vec2(0.8, 0.6)) * look.y + f.jitter * look.z;\n  float spoke = 1.0;\n  if (uPreset == 5) {\n    float facing = dot(normalize(sweep + 0.0001), dir);\n    phase = f.jitter * 2.4 + facing * 0.6 + length(sweep) * 0.8;\n    spoke = 0.3 + 0.7 * smoothstep(0.25, 0.95, abs(facing));\n  }\n  vec3 tint = hue(phase);\n  if (uPreset == 7) tint = mix(tint, metal, 0.65);\n  float glint = pow(max(dot(normalize(vec3(f.facet, 1.0)), halfway), 0.0), 24.0) * step(0.001, length(f.facet));\n  bool layered = uPreset == 2 || uPreset == 4 || uPreset == 5 || uPreset == 7;\n  vec3 foil = (layered ? tint : mix(tint, vec3(1.0), 0.12)) * (1.15 + 0.3 * sheen) + metal * glint * 1.2;\n  float tilted = smoothstep(0.02, 0.21, length(sin(uTilt)));\n  float awake = mix(0.2, 1.0, tilted);\n  float strength = uIntensity * f.mask * (1.0 - frame) * awake;\n  float band = uPreset == 5 ? spoke : layered ? 0.25 + 0.75 * smoothstep(0.3, 0.95, 0.5 + 0.5 * cos(phase * TAU * 0.5 + 1.3)) : 1.0;\n  vec3 color = layered\n    ? 1.0 - (1.0 - art) * (1.0 - clamp(foil * look.w * band * strength, 0.0, 1.0))\n    : mix(art, foil, clamp(strength * look.w, 0.0, 1.0));\n  color += sparkles(p, halfway, sweep, mix(0.55, 1.0, tilted)) * uEdge * frame;\n  color += uFoil * sheen * 0.12 * frame;\n  color += vec3(sheen * 0.07 + shine * 0.3) * uGlare;\n  color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));\n  outColor = vec4(color * alpha, alpha);\n}\n";

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function parseColor(value) {
    var fallback = [0.78, 0.8, 0.84];
    try {
      var ctx = document.createElement("canvas").getContext("2d");
      if (!ctx) return fallback;
      ctx.fillStyle = "#000000";
      ctx.fillStyle = value;
      var resolved = ctx.fillStyle;
      if (resolved.charAt(0) !== "#" || resolved.length !== 7) return fallback;
      return [1, 3, 5].map(function (i) {
        return Math.pow(parseInt(resolved.slice(i, i + 2), 16) / 255, 2.2);
      });
    } catch (error) {
      return fallback;
    }
  }

  function compile(gl, type, source) {
    var shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  }

  function create(host, options) {
    if (!host || !host.appendChild) return null;
    var opts = {};
    Object.keys(DEFAULTS).forEach(function (key) { opts[key] = DEFAULTS[key]; });
    Object.keys(options || {}).forEach(function (key) { opts[key] = options[key]; });
    var presetIndex = Math.max(0, PRESETS.indexOf(opts.preset));
    var settings = {
      preset: presetIndex,
      intensity: clamp(Number(opts.intensity) || 0, 0, 1),
      scale: clamp(Number(opts.scale) || 0.25, 0.25, 4),
      edgeSparkle: clamp(Number(opts.edgeSparkle) || 0, 0, 1),
      frame: clamp(Number(opts.frame) || 0, 0, 20) / 100,
      glare: clamp(Number(opts.glare) || 0, 0, 1),
      foil: parseColor(opts.foilColor),
      radius: Math.max(0, Number(opts.radius) || 0),
      tiltMax: clamp(Number(opts.tiltMax) || 0, 0, 45),
      hoverScale: clamp(Number(opts.hoverScale) || 1, 0.8, 1.3),
      idle: opts.idle !== false,
      shadow: opts.shadow !== false,
      flipDuration: clamp(Number(opts.flipDuration) || 520, 120, 800)
    };
    var reduce = false;
    try {
      reduce = !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (error) {
      reduce = false;
    }
    var mobile = false;
    try {
      mobile = !!(root.matchMedia && root.matchMedia("(max-width: 768px)").matches);
    } catch (error) {
      mobile = false;
    }
    var forced = !!root.STAR_HOLO_FORCE_FALLBACK;
    var flippable = !!opts.backImage;
    var flipped = false;
    var alive = true;

    var wrapper = document.createElement("div");
    wrapper.className = "holo-card-wrap";
    var card = document.createElement("div");
    card.className = "holo-card";
    card.setAttribute("role", "button");
    card.tabIndex = 0;
    card.setAttribute("aria-label", (opts.alt || "塔罗牌") + "，轻点翻开卡背");
    card.setAttribute("aria-pressed", "false");
    card.style.setProperty("--hc-radius", settings.radius + "px");
    card.style.setProperty("--hc-ratio", opts.ratio || CARD_RATIO);
    card.style.setProperty("--hc-flip-ms", settings.flipDuration + "ms");
    if (reduce) card.setAttribute("data-reduced", "");

    var shadow = null;
    if (settings.shadow) {
      shadow = document.createElement("span");
      shadow.className = "holo-card__shadow";
      shadow.setAttribute("aria-hidden", "true");
    }

    var rotor = document.createElement("div");
    rotor.className = "holo-card__rotor";

    var front = document.createElement("div");
    front.className = "holo-card__face holo-card__face--front";
    var frontImg = document.createElement("img");
    frontImg.src = opts.image || "";
    frontImg.alt = "";
    frontImg.setAttribute("aria-hidden", "true");
    frontImg.draggable = false;
    frontImg.decoding = "async";
    front.appendChild(frontImg);

    var canvas = document.createElement("canvas");
    canvas.className = "holo-card__canvas";
    canvas.setAttribute("aria-hidden", "true");
    front.appendChild(canvas);

    var back = document.createElement("div");
    back.className = "holo-card__face holo-card__face--back";
    var backImg = document.createElement("img");
    backImg.src = opts.backImage;
    backImg.alt = "";
    backImg.setAttribute("aria-hidden", "true");
    backImg.draggable = false;
    backImg.decoding = "async";
    var backFallbackStep = 0;
    backImg.addEventListener("error", function () {
      if (backFallbackStep === 0) {
        backFallbackStep = 1;
        backImg.src = BACK_FALLBACK_PNG;
      } else if (backFallbackStep === 1) {
        backFallbackStep = 2;
        backImg.src = BACK_FALLBACK_LEGACY;
      }
    });
    back.appendChild(backImg);

    rotor.appendChild(front);
    rotor.appendChild(back);
    if (shadow) card.appendChild(shadow);
    card.appendChild(rotor);

    var hint = document.createElement("p");
    hint.className = "holo-card__hint";
    hint.textContent = opts.hintFront;
    var live = document.createElement("span");
    live.className = "sr-only holo-card__live";
    live.setAttribute("role", "status");
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");

    wrapper.appendChild(card);
    if (flippable) {
      wrapper.appendChild(hint);
      wrapper.appendChild(live);
    }
    host.textContent = "";
    host.appendChild(wrapper);

    var gl = null;
    var program = null;
    var texture = null;
    var buffer = null;
    var uniforms = {};
    var textureReady = false;
    var fallback = forced;
    var useGL = !forced && !reduce;

    if (useGL) {
      try {
        gl = canvas.getContext("webgl2", {
          alpha: true,
          premultipliedAlpha: true,
          antialias: false,
          preserveDrawingBuffer: true
        });
      } catch (error) {
        gl = null;
      }
      if (!gl) {
        fallback = true;
        useGL = false;
      }
    }

    if (!useGL) {
      canvas.remove();
      if (fallback) card.setAttribute("data-fallback", "");
    } else {
      var vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
      var fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
      if (vertex && fragment) {
        program = gl.createProgram();
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.bindAttribLocation(program, 0, "position");
        gl.linkProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          gl.deleteProgram(program);
          program = null;
        }
      }
      if (program) {
        buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
        [
          "uArt", "uSize", "uAspect", "uTilt", "uLight", "uDistance", "uPreset", "uIntensity",
          "uScale", "uEdge", "uFrame", "uRadius", "uGlare", "uFoil", "uReady"
        ].forEach(function (name) { uniforms[name] = gl.getUniformLocation(program, name); });
      } else {
        fallback = true;
        useGL = false;
        card.setAttribute("data-fallback", "");
        canvas.remove();
      }
    }

    var state = {
      tiltX: 0, tiltY: 0, tiltVX: 0, tiltVY: 0,
      lightX: 0.36, lightY: 0.26, lightVX: 0, lightVY: 0,
      lift: 1, liftV: 0, turn: 0, turnV: 0,
      flipFrom: 0, flipTo: 0, flipStart: 0, flipping: false,
      intro: false, introStart: 0, introCancelled: false,
      holding: false, holdStart: 0, settlingUntil: 0,
      clock: Math.random() * 40
    };
    card.setAttribute("data-input", mobile ? "touch" : "pointer");
    var pointer = { x: 0.5, y: 0.5, inside: false };
    var raf = 0;
    var last = 0;
    var visible = true;
    var calm = 0;
    var press = null;
    var pressTimer = 0;
    var suppressClickUntil = 0;
    var resizeObserver = null;
    var visibilityObserver = null;
    var contextLostHandler = null;

    var draw = function () {
      if (!gl || !program || !alive) return;
      var w = canvas.width;
      var h = canvas.height;
      if (!w || !h) return;
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(uniforms.uArt, 0);
      gl.uniform2f(uniforms.uSize, w, h);
      gl.uniform1f(uniforms.uAspect, h / w);
      gl.uniform2f(uniforms.uTilt, (state.tiltX * Math.PI) / 180, ((state.tiltY + state.turn) * Math.PI) / 180);
      gl.uniform2f(uniforms.uLight, state.lightX, state.lightY);
      gl.uniform1f(uniforms.uDistance, PERSPECTIVE / Math.max(1, canvas.clientWidth));
      gl.uniform1i(uniforms.uPreset, settings.preset);
      gl.uniform1f(uniforms.uIntensity, settings.intensity * (state.intro ? INTRO_BOOST : state.holding ? ACTIVE_BOOST : 1));
      gl.uniform1f(uniforms.uScale, settings.scale);
      gl.uniform1f(uniforms.uEdge, settings.edgeSparkle);
      gl.uniform1f(uniforms.uFrame, settings.frame);
      gl.uniform1f(uniforms.uRadius, settings.radius / Math.max(1, canvas.clientWidth));
      gl.uniform1f(uniforms.uGlare, settings.glare);
      gl.uniform3f(uniforms.uFoil, settings.foil[0], settings.foil[1], settings.foil[2]);
      gl.uniform1f(uniforms.uReady, textureReady ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    var spring = function (value, velocity, target, stiffness, damping, dt) {
      var next = velocity + ((target - value) * stiffness - velocity * damping) * dt;
      return [value + next * dt, next];
    };

    var beginIntro = function () {
      if (reduce || fallback || !textureReady || !alive || state.introCancelled) return;
      state.intro = true;
      state.introStart = root.performance.now();
      state.settlingUntil = 0;
      card.setAttribute("data-intro", "");
      wake();
    };

    var cancelIntro = function () {
      state.introCancelled = true;
      if (!state.intro) return;
      state.intro = false;
      card.removeAttribute("data-intro");
      card.removeAttribute("data-intro-tilt");
      card.removeAttribute("data-intro-light");
      state.tiltX = 0;
      state.tiltY = 0;
      state.lightX = 0.5;
      state.lightY = 0.5;
      wake();
    };

    var startSettle = function () {
      pointer.inside = false;
      state.settlingUntil = root.performance.now() + SETTLE_MS;
      wake();
    };

    var tick = function (now) {
      raf = 0;
      if (!alive || !visible || reduce || fallback) return;
      var dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000));
      last = now;

      /* 入场：一次 tilt -6° → +6° → 0（手机 ±5.5°）+ 光扫 0.12 → 0.88，不循环 */
      if (state.intro) {
        var introProgress = clamp((now - state.introStart) / INTRO_MS, 0, 1);
        var introRange = mobile ? 5.5 : 6;
        var firstHalf = clamp(introProgress / 0.45, 0, 1);
        var secondHalf = clamp((introProgress - 0.45) / 0.55, 0, 1);
        var introTilt = introProgress < 0.45
          ? -introRange + 2 * introRange * (firstHalf * firstHalf * (3 - 2 * firstHalf))
          : introRange * (1 - (secondHalf * secondHalf * (3 - 2 * secondHalf)));
        var lightProgress = clamp(introProgress / 0.7, 0, 1);
        var easedLight = lightProgress * lightProgress * (3 - 2 * lightProgress);
        state.tiltX = 0;
        state.tiltY = introTilt;
        state.lightX = 0.12 + 0.76 * easedLight;
        state.lightY = 0.4;
        state.lift = 1;
        card.setAttribute("data-intro-tilt", state.tiltY.toFixed(2));
        card.setAttribute("data-intro-light", state.lightX.toFixed(2));
        if (introProgress >= 1) {
          state.intro = false;
          state.tiltY = 0;
          state.tiltVX = 0;
          state.tiltVY = 0;
          state.lightX = 0.5;
          state.lightY = 0.5;
          card.removeAttribute("data-intro");
          card.removeAttribute("data-intro-tilt");
          card.removeAttribute("data-intro-light");
        }
        rotor.style.transform = "perspective(" + PERSPECTIVE + "px) rotateX(0deg) rotateY(" + state.tiltY + "deg)";
        if (shadow) shadow.style.transform = "translate(0, 0)";
        draw();
        if (state.intro) raf = root.requestAnimationFrame(tick);
        else if (!mobile && pointer.inside) wake();
        return;
      }

      var settling = state.settlingUntil > now;
      var holdTilt = mobile ? 5.5 : 5;
      var holdProgress = state.holding ? clamp((now - state.holdStart) / HOLD_SWEEP_MS, 0, 1) : 0;
      var followPointer = !state.holding && (!mobile && pointer.inside);
      var targetX = 0;
      var targetY = 0;
      var lightX = 0.5;
      var lightY = 0.5;
      var lift = 1;
      if (state.flipping || settling) {
        /* 翻面 / 松手回正时暂停 tilt 与微光 */
        targetX = 0; targetY = 0; lightX = 0.5; lightY = 0.5; lift = 1;
      } else if (state.holding) {
        /* 按住固定在 5° / 4.5°，并做一次 1200ms 慢光扫 */
        targetX = 0;
        targetY = holdTilt;
        lightX = 0.2 + 0.6 * holdProgress;
        lightY = 0.45;
        lift = 1;
      } else if (followPointer) {
        targetX = (0.5 - pointer.y) * 2 * settings.tiltMax;
        targetY = (pointer.x - 0.5) * 2 * settings.tiltMax;
        lightX = pointer.x;
        lightY = pointer.y;
        lift = settings.hoverScale;
      }
      var steps = Math.ceil(dt / (1 / 240));
      var h = dt / steps;
      for (var i = 0; i < steps; i += 1) {
        var sx = spring(state.tiltX, state.tiltVX, targetX, 150, 16, h);
        state.tiltX = sx[0]; state.tiltVX = sx[1];
        var sy = spring(state.tiltY, state.tiltVY, targetY, 150, 16, h);
        state.tiltY = sy[0]; state.tiltVY = sy[1];
        var lx = spring(state.lightX, state.lightVX, lightX, 220, 30, h);
        state.lightX = lx[0]; state.lightVX = lx[1];
        var ly = spring(state.lightY, state.lightVY, lightY, 220, 30, h);
        state.lightY = ly[0]; state.lightVY = ly[1];
        var li = spring(state.lift, state.liftV, lift, 320, 30, h);
        state.lift = li[0]; state.liftV = li[1];
      }
      if (state.flipping) {
        var progress = clamp((now - state.flipStart) / settings.flipDuration, 0, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        state.turn = state.flipFrom + (state.flipTo - state.flipFrom) * eased;
        if (progress >= 1) {
          state.turn = state.flipTo;
          state.flipping = false;
        }
      }
      rotor.style.transform = "perspective(" + PERSPECTIVE + "px) scale(" + state.lift + ") rotateX(" + state.tiltX + "deg) rotateY(" + (state.tiltY + state.turn) + "deg)";
      if (shadow) shadow.style.transform = "translate(" + (-state.tiltY * 0.7) + "px, " + (state.tiltX * 0.7) + "px) scale(" + (0.9 + (state.lift - 1) * 1.5) + ")";
      if (Math.cos(((state.tiltY + state.turn) * Math.PI) / 180) > -0.05) draw();
      var motion = Math.abs(state.tiltVX) + Math.abs(state.tiltVY) + Math.abs(state.liftV) * 40 +
        (Math.abs(state.lightVX) + Math.abs(state.lightVY)) * 60 +
        Math.abs(state.tiltX - targetX) + Math.abs(state.tiltY - targetY);
      calm = motion > 0.02 ? 0 : calm + dt;
      if (!visible || (!state.flipping && !settling && calm > 0.3)) return;
      raf = root.requestAnimationFrame(tick);
    };

    var wake = function () {
      if (raf || !alive || !visible || reduce || fallback) return;
      calm = 0;
      last = root.performance.now();
      raf = root.requestAnimationFrame(tick);
    };

    var resize = function () {
      if (!gl || !program || !alive) return;
      var dpr = Math.min(root.devicePixelRatio || 1, 2);
      var w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      var h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      draw();
      wake();
    };

    var loadTexture = function (src) {
      if (!gl || !program || !src) return;
      textureReady = false;
      var img = new Image();
      img.decoding = "async";
      img.onload = function () {
        if (!alive || !gl || !program) return;
        try {
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.generateMipmap(gl.TEXTURE_2D);
          textureReady = true;
          card.setAttribute("data-ready", "");
          beginIntro();
          draw();
          wake();
        } catch (error) {
          textureReady = false;
        }
      };
      img.src = src;
    };

    var applyReduced = function () {
      rotor.style.transform = "perspective(" + PERSPECTIVE + "px) rotateY(" + (flipped ? 180 : 0) + "deg)";
      if (shadow) shadow.style.transform = "translate(0, 0)";
    };

    var flipTimer = 0;
    var toggle = function () {
      if (!flippable) return;
      if (state.flipping) return;
      cancelIntro();
      flipped = !flipped;
      card.setAttribute("aria-pressed", flipped ? "true" : "false");
      card.setAttribute("aria-label", (opts.alt || "塔罗牌") + (flipped ? "，轻点查看正面" : "，轻点翻开卡背"));
      if (flipped) card.setAttribute("data-flipped", "");
      else card.removeAttribute("data-flipped");
      hint.textContent = flipped ? opts.hintBack : opts.hintFront;
      live.textContent = flipped ? "已翻到卡背" : "已回到正面";
      if (reduce) {
        applyReduced();
        return;
      }
      state.flipFrom = state.turn;
      state.flipTo = flipped ? 180 : 0;
      state.flipStart = root.performance.now();
      state.flipping = true;
      if (fallback) {
        /* CSS 3D 过渡负责翻转；这里只做 1 次节流，避免 520ms 内叠加 */
        root.clearTimeout(flipTimer);
        flipTimer = root.setTimeout(function () {
          state.flipping = false;
        }, settings.flipDuration + 20);
        return;
      }
      wake();
    };

    var updatePointer = function (event) {
      var rect = event.currentTarget.getBoundingClientRect();
      pointer.x = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      pointer.y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
      pointer.inside = true;
    };

    var onPointerEnter = function (event) {
      if (event.pointerType !== "mouse") return;
      updatePointer(event);
      wake();
    };

    var onPointerDown = function (event) {
      cancelIntro();
      if (press) return;
      updatePointer(event);
      press = {
        x: event.clientX,
        y: event.clientY,
        start: root.performance.now(),
        id: event.pointerId,
        holding: false
      };
      state.holding = false;
      card.removeAttribute("data-holding");
      if (pressTimer) root.clearTimeout(pressTimer);
      pressTimer = root.setTimeout(function () {
        if (!press || press.id !== event.pointerId) return;
        press.holding = true;
        state.holding = true;
        state.holdStart = root.performance.now();
        state.settlingUntil = 0;
        card.setAttribute("data-holding", "");
        wake();
      }, HOLD_MS);
      wake();
    };

    var onPointerMove = function (event) {
      if (!press) {
        if (event.pointerType === "mouse") {
          updatePointer(event);
          wake();
        }
        return;
      }
      if (event.pointerId !== press.id) return;
      updatePointer(event);
      var distance = Math.sqrt(
        Math.pow(event.clientX - press.x, 2) + Math.pow(event.clientY - press.y, 2)
      );
      if (distance > MOVE_CANCEL) {
        if (pressTimer) {
          root.clearTimeout(pressTimer);
          pressTimer = 0;
        }
        if (!press.holding) {
          press.holding = true;
          state.holding = true;
          state.holdStart = root.performance.now();
          card.setAttribute("data-holding", "");
        }
        wake();
      }
    };

    var onPointerUp = function (event) {
      if (!press) return;
      if (pressTimer) {
        root.clearTimeout(pressTimer);
        pressTimer = 0;
      }
      var elapsed = root.performance.now() - press.start;
      var distance = Math.sqrt(
        Math.pow(event.clientX - press.x, 2) + Math.pow(event.clientY - press.y, 2)
      );
      var wasHolding = press.holding;
      press = null;
      state.holding = false;
      card.removeAttribute("data-holding");
      suppressClickUntil = root.performance.now() + 600;
      if (!wasHolding && elapsed < HOLD_MS && distance < MOVE_CANCEL) {
        toggle();
        return;
      }
      startSettle();
    };

    var onPointerCancel = function () {
      if (pressTimer) {
        root.clearTimeout(pressTimer);
        pressTimer = 0;
      }
      press = null;
      state.holding = false;
      card.removeAttribute("data-holding");
      startSettle();
    };

    var onPointerLeave = function () {
      if (pressTimer) {
        root.clearTimeout(pressTimer);
        pressTimer = 0;
      }
      press = null;
      state.holding = false;
      card.removeAttribute("data-holding");
      startSettle();
    };

    var onKeyDown = function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      if (!event.repeat) toggle();
    };
    var onClick = function (event) {
      event.preventDefault();
      if (root.performance.now() < suppressClickUntil) return;
      toggle();
    };
    var onVisibility = function () {
      if (root.document.hidden) return;
      wake();
    };
    var onContextLost = function (event) {
      event.preventDefault();
      textureReady = false;
    };

    card.addEventListener("pointerenter", onPointerEnter);
    card.addEventListener("pointermove", onPointerMove);
    card.addEventListener("pointerdown", onPointerDown);
    card.addEventListener("pointerup", onPointerUp);
    card.addEventListener("pointerleave", onPointerLeave);
    card.addEventListener("pointercancel", onPointerCancel);
    card.addEventListener("click", onClick);
    card.addEventListener("keydown", onKeyDown);
    root.document.addEventListener("visibilitychange", onVisibility);
    if (canvas) canvas.addEventListener("webglcontextlost", onContextLost);

    if (reduce) {
      applyReduced();
    } else if (!fallback) {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(canvas);
      loadTexture(opts.image);
      resize();
    }

    try {
      visibilityObserver = new IntersectionObserver(function (entries) {
        visible = entries.some(function (entry) { return entry.isIntersecting; });
        if (visible) wake();
      });
      visibilityObserver.observe(card);
    } catch (error) {
      visible = true;
    }

    var handle = {
      element: card,
      canvas: canvas,
      destroy: function () {
        if (!alive) return;
        alive = false;
        if (raf) root.cancelAnimationFrame(raf);
        raf = 0;
        if (flipTimer) root.clearTimeout(flipTimer);
        if (pressTimer) root.clearTimeout(pressTimer);
        card.removeEventListener("pointerenter", onPointerEnter);
        card.removeEventListener("pointermove", onPointerMove);
        card.removeEventListener("pointerdown", onPointerDown);
        card.removeEventListener("pointerup", onPointerUp);
        card.removeEventListener("pointerleave", onPointerLeave);
        card.removeEventListener("pointercancel", onPointerCancel);
        card.removeEventListener("click", onClick);
        card.removeEventListener("keydown", onKeyDown);
        root.document.removeEventListener("visibilitychange", onVisibility);
        if (canvas) canvas.removeEventListener("webglcontextlost", onContextLost);
        if (resizeObserver) resizeObserver.disconnect();
        if (visibilityObserver) visibilityObserver.disconnect();
        if (gl) {
          if (texture) gl.deleteTexture(texture);
          if (buffer) gl.deleteBuffer(buffer);
          if (program) gl.deleteProgram(program);
          var lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        host.textContent = "";
      },
      flip: toggle,
      isFlipped: function () { return flipped; },
      isReady: function () { return textureReady; },
      isFallback: function () { return fallback; },
      samplePixel: function () {
        if (!gl || !program || !alive) return null;
        var pixel = new Uint8Array(4);
        try {
          gl.readPixels(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        } catch (error) {
          return null;
        }
        return [pixel[0], pixel[1], pixel[2], pixel[3]];
      }
    };
    return handle;
  }

  root.STAR_HOLO = {
    create: create,
    PRESETS: PRESETS,
    DEFAULTS: DEFAULTS,
    BACK_IMAGE: BACK_IMAGE
  };
})(typeof window !== "undefined" ? window : globalThis);
