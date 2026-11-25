/**
 * Blueprint Swarm — 面向 Kyou Blog 原创设计的多智能体页面蓝图解构与重绘引擎。
 *
 * 特性：
 * - 首屏零体积占用，仅在用户召唤（Ctrl/⌘+K > 蓝图重绘、Alt+Shift+S 或页脚入口）时按需懒加载；
 * - Shadow DOM 完全隔离画布、CAD 标尺、辅助线与 HUD 控件，退出后零残留恢复原页面；
 * - 自动感知当前皮肤（曜石暗色观测台 / 纸墨出版物版画），扫描真实 DOM 拆解为基准参考线、
 *   结构框体、Canvas/配图扫描与排版文字流，并识别同构卡片执行间距测绘复制；
 * - 内置 Web Audio API 程序化合成机械微动与声像定位泛音（可随时静音）。
 */

type BlueprintKind = "frame" | "text" | "media" | "rule";
type ToolMode = "arrow" | "cross" | "ibeam" | "dup" | "guide";

type Rect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

type BlueprintNode = {
  id: number;
  kind: BlueprintKind;
  rect: Rect;
  parentId: number | null;
  cloneFromId: number | null;
  spacingFromClone?: { x1: number; y1: number; x2: number; y2: number; gap: number; axis: "x" | "y" };
  html?: string;
  text?: string;
  mediaSrc?: string;
  cssText: string;
  bgColor: string;
  borderColor: string;
  borderRadius: string;
  done: boolean;
  claimed: boolean;
  nodeEl?: HTMLElement;
};

type GuideLine = {
  id: number;
  axis: "x" | "y";
  pos: number;
  done: boolean;
  claimed: boolean;
};

type AgentState = {
  id: number;
  name: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tool: ToolMode;
  busy: boolean;
  label: string;
  el: SVGGElement;
  pathEl: SVGPathElement;
  badgeRect: SVGRectElement;
  badgeText: SVGTextElement;
};

const AGENTS_ROSTER = [
  { name: "Turing", color: "#e5a742" },
  { name: "Lovelace", color: "#06b6d4" },
  { name: "Hopper", color: "#10b981" },
  { name: "Thompson", color: "#3b82f6" },
  { name: "Ritchie", color: "#f97316" },
  { name: "Knuth", color: "#a855f7" },
  { name: "Liskov", color: "#ec4899" },
  { name: "Lamport", color: "#14b8a6" },
  { name: "Shannon", color: "#eab308" },
  { name: "Dijkstra", color: "#6366f1" },
  { name: "Kay", color: "#ef4444" },
  { name: "Hamilton", color: "#22c55e" },
] as const;

const SVG_NS = "http://www.w3.org/2000/svg";
const RULER_SIZE = 20;

const TOOL_PATHS: Record<ToolMode, string> = {
  arrow: "M2 2 L5.8 16.5 L9.1 11.4 L14.8 9.8 Z",
  dup: "M2 2 L5.8 16.5 L9.1 11.4 L14.8 9.8 Z M6.5 5.5 L10.3 20 L13.6 14.9 L19.3 13.3 Z",
  cross: "M10 2 V18 M2 10 H18",
  ibeam: "M7 3 H13 M10 3 V17 M7 17 H13",
  guide: "M2 10 L6 6 V9 H14 V6 L18 10 L14 14 V11 H6 V14 Z",
};

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

const alphaOf = (color: string): number => {
  if (!color || color === "transparent") return 0;
  const rgba = color.match(/rgba?\(([^)]+)\)/);
  if (!rgba) return 1;
  const parts = rgba[1].split(/[,\s/]+/).filter(Boolean);
  if (parts.length < 4) return 1;
  const raw = parts[3];
  return raw.endsWith("%") ? Number.parseFloat(raw) / 100 : Number.parseFloat(raw);
};

class BlueprintSynth {
  private ctx: AudioContext | null = null;
  public muted = false;
  private lastNoteAt = 0;
  private static readonly SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

  private ensure(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensure();
  }

  tick(panX = 0, freq = 1400, gainVal = 0.018): void {
    const ctx = this.ensure();
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.35), now + 0.022);

    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
    panner.pan.setValueAtTime(clamp(panX, -0.85, 0.85), now);

    osc.connect(gain).connect(panner).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  chime(normX: number, weight = 0.5): void {
    const ctx = this.ensure();
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    if (now - this.lastNoteAt < 0.09) return;
    this.lastNoteAt = now;

    const idx = clamp(
      Math.floor((1 - clamp(weight, 0, 1)) * (BlueprintSynth.SCALE.length - 1)),
      0,
      BlueprintSynth.SCALE.length - 1,
    );
    const freq = BlueprintSynth.SCALE[idx];

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.024, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    panner.pan.setValueAtTime(clamp(normX * 2 - 1, -0.8, 0.8), now);
    osc.connect(gain).connect(panner).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  finale(): void {
    const ctx = this.ensure();
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.055);
      gain.gain.setValueAtTime(0.0001, now + i * 0.055);
      gain.gain.linearRampToValueAtTime(0.026, now + i * 0.055 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.055 + 0.75);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.8);
    });
  }

  close(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

const COPY_TEXT_PROPS = [
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "color",
  "text-transform",
  "text-align",
] as const;

const COPY_BOX_PROPS = [
  "background-color",
  "background-image",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "border-radius",
  "box-shadow",
] as const;

const captureCanvasOrSvg = (el: Element, rect: DOMRect): string | null => {
  if (el instanceof HTMLCanvasElement) {
    try {
      return el.toDataURL("image/png");
    } catch {
      return null;
    }
  }
  if (el instanceof HTMLImageElement) {
    return el.currentSrc || el.src || null;
  }
  if (el instanceof SVGSVGElement && rect.width >= 14 && rect.height >= 14) {
    try {
      const clone = el.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("xmlns", SVG_NS);
      const computed = getComputedStyle(el);
      clone.style.color = computed.color;
      if (!clone.getAttribute("width")) clone.setAttribute("width", `${Math.round(rect.width)}`);
      if (!clone.getAttribute("height")) clone.setAttribute("height", `${Math.round(rect.height)}`);
      const xml = new XMLSerializer().serializeToString(clone);
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
    } catch {
      return null;
    }
  }
  return null;
};

const hasDirectText = (el: HTMLElement): boolean => {
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE && (child.textContent ?? "").trim().length > 0) {
      return true;
    }
  }
  return false;
};

const scanDocumentBlueprint = (): {
  nodes: BlueprintNode[];
  guides: GuideLine[];
  docW: number;
  docH: number;
} => {
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const docW = document.documentElement.clientWidth;
  const docH = Math.min(document.documentElement.scrollHeight, 24_000);
  const nodes: BlueprintNode[] = [];
  let nextId = 1;

  const isVisualBox = (el: HTMLElement, st: CSSStyleDeclaration, r: DOMRect): boolean => {
    if (r.width < 16 || r.height < 12) return false;
    const bgAlpha = alphaOf(st.backgroundColor);
    const hasBg = (bgAlpha > 0.02 && el !== document.body) || (st.backgroundImage && st.backgroundImage !== "none");
    const hasBorder = ["Top", "Right", "Bottom", "Left"].some(
      (side) =>
        Number.parseFloat(st.getPropertyValue(`border-${side.toLowerCase()}-width`)) >= 1 &&
        st.getPropertyValue(`border-${side.toLowerCase()}-style`) !== "none" &&
        alphaOf(st.getPropertyValue(`border-${side.toLowerCase()}-color`)) > 0.03,
    );
    return Boolean(hasBg || hasBorder);
  };

  const walk = (el: Element, parentFrameId: number | null) => {
    if (nodes.length >= 420) return;
    if (!(el instanceof HTMLElement || el instanceof SVGSVGElement)) return;
    if (el.id === "kyou-blueprint-swarm-host") return;

    const tag = el.tagName.toLowerCase();
    if (["script", "style", "noscript", "dialog", "head", "meta", "link"].includes(tag)) return;

    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || Number.parseFloat(st.opacity) < 0.05) {
      return;
    }

    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 1 || r.top + scrollY > docH) return;

    const absRect: Rect = {
      x: Math.round(r.left + scrollX),
      y: Math.round(r.top + scrollY),
      w: Math.round(r.width),
      h: Math.round(r.height),
    };

    // 1. 图像 / 画布 / 独立矢量图
    if (tag === "canvas" || tag === "img" || tag === "svg") {
      if (absRect.w >= 14 && absRect.h >= 14) {
        const src = captureCanvasOrSvg(el, r);
        if (src) {
          nodes.push({
            id: nextId++,
            kind: "media",
            rect: absRect,
            parentId: parentFrameId,
            cloneFromId: null,
            mediaSrc: src,
            cssText: `border-radius:${st.borderRadius};`,
            bgColor: "transparent",
            borderColor: st.borderColor,
            borderRadius: st.borderRadius,
            done: false,
            claimed: false,
          });
        }
      }
      return;
    }

    if (!(el instanceof HTMLElement)) return;

    // 2. 分割线 <hr> 或纯底边框标题线
    if (tag === "hr") {
      nodes.push({
        id: nextId++,
        kind: "rule",
        rect: { ...absRect, h: Math.max(1, absRect.h) },
        parentId: parentFrameId,
        cloneFromId: null,
        cssText: `background:${st.borderTopColor || "currentColor"};`,
        bgColor: st.borderTopColor,
        borderColor: st.borderTopColor,
        borderRadius: "0px",
        done: false,
        claimed: false,
      });
      return;
    }

    let currentParent = parentFrameId;

    // 3. 视觉容器框体
    if (isVisualBox(el, st, r)) {
      const boxStyles = COPY_BOX_PROPS.map((p) => `${p}:${st.getPropertyValue(p)}`).join(";");
      const frameId = nextId++;
      nodes.push({
        id: frameId,
        kind: "frame",
        rect: absRect,
        parentId: parentFrameId,
        cloneFromId: null,
        cssText: boxStyles,
        bgColor: st.backgroundColor,
        borderColor: st.borderTopColor || st.borderColor,
        borderRadius: st.borderRadius,
        done: false,
        claimed: false,
      });
      currentParent = frameId;
    }

    // 4. 叶级排版文本块（标题、段落、行内标签、按钮文案、代码行）
    const leafLike =
      ["h1", "h2", "h3", "h4", "p", "time", "kbd", "figcaption", "blockquote", "code", "span", "a", "button", "label"].includes(tag) &&
      el.querySelectorAll("div, section, article, ul, ol, pre, table, figure").length === 0 &&
      el.querySelectorAll("img, canvas, svg").length === 0;

    const plain = (el.innerText || "").replace(/\s+/g, " ").trim();
    if ((leafLike || (hasDirectText(el) && el.children.length === 0)) && plain.length > 0 && absRect.w >= 8 && absRect.h >= 10) {
      const typo = COPY_TEXT_PROPS.map((p) => `${p}:${st.getPropertyValue(p)}`).join(";");
      nodes.push({
        id: nextId++,
        kind: "text",
        rect: absRect,
        parentId: currentParent,
        cloneFromId: null,
        text: plain.slice(0, 260),
        cssText: `${typo};padding:${st.paddingTop} ${st.paddingRight} ${st.paddingBottom} ${st.paddingLeft};`,
        bgColor: "transparent",
        borderColor: "transparent",
        borderRadius: "0px",
        done: false,
        claimed: false,
      });
      return;
    }

    for (const child of Array.from(el.children)) {
      walk(child, currentParent);
    }
  };

  walk(document.body, null);

  // 识别同尺寸相邻卡片以触发 Alt+Drag 间距测绘复制动效
  const frames = nodes.filter((n) => n.kind === "frame" && n.rect.w >= 90 && n.rect.h >= 28);
  for (let i = 1; i < frames.length; i++) {
    const prev = frames[i - 1];
    const curr = frames[i];
    if (prev.parentId !== curr.parentId) continue;
    const sameSize = Math.abs(prev.rect.w - curr.rect.w) <= 8 && Math.abs(prev.rect.h - curr.rect.h) <= 18;
    if (!sameSize) continue;

    const sameRow = Math.abs(prev.rect.y - curr.rect.y) <= 6 && curr.rect.x > prev.rect.x + prev.rect.w;
    const sameCol = Math.abs(prev.rect.x - curr.rect.x) <= 6 && curr.rect.y > prev.rect.y + prev.rect.h;

    if (sameRow) {
      const gap = curr.rect.x - (prev.rect.x + prev.rect.w);
      if (gap >= 4 && gap <= 120) {
        curr.cloneFromId = prev.id;
        curr.spacingFromClone = {
          x1: prev.rect.x + prev.rect.w,
          y1: Math.round(prev.rect.y + prev.rect.h / 2),
          x2: curr.rect.x,
          y2: Math.round(curr.rect.y + curr.rect.h / 2),
          gap,
          axis: "x",
        };
      }
    } else if (sameCol) {
      const gap = curr.rect.y - (prev.rect.y + prev.rect.h);
      if (gap >= 0 && gap <= 80) {
        curr.cloneFromId = prev.id;
        curr.spacingFromClone = {
          x1: Math.round(prev.rect.x + Math.min(80, prev.rect.w * 0.25)),
          y1: prev.rect.y + prev.rect.h,
          x2: Math.round(curr.rect.x + Math.min(80, curr.rect.w * 0.25)),
          y2: curr.rect.y,
          gap,
          axis: "y",
        };
      }
    }
  }

  // 提取高频左对齐轴作为 CAD 基准参考线（最多 4 条）
  const xBuckets = new Map<number, number>();
  for (const n of nodes) {
    if (n.rect.x < 24 || n.rect.x > docW - 60) continue;
    const snapped = Math.round(n.rect.x / 4) * 4;
    xBuckets.set(snapped, (xBuckets.get(snapped) ?? 0) + 1);
  }
  const guides: GuideLine[] = [...xBuckets.entries()]
    .filter(([, count]) => count >= 4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([pos], idx) => ({
      id: idx + 1,
      axis: "x" as const,
      pos,
      done: false,
      claimed: false,
    }));

  // 加上页头底边水平基准线
  const headerEl = document.querySelector(".site-header");
  if (headerEl) {
    const hr = headerEl.getBoundingClientRect();
    guides.unshift({
      id: 0,
      axis: "y",
      pos: Math.round(hr.bottom + scrollY),
      done: false,
      claimed: false,
    });
  }

  nodes.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);

  return { nodes, guides, docW, docH };
};

class BlueprintSession {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private stageEl!: HTMLDivElement;
  private wireSvg!: SVGSVGElement;
  private cursorSvg!: SVGSVGElement;
  private rulerTop!: HTMLCanvasElement;
  private rulerLeft!: HTMLCanvasElement;
  private statusEl!: HTMLSpanElement;
  private progressEl!: HTMLSpanElement;
  private speedBtn!: HTMLButtonElement;
  private tourBtn!: HTMLButtonElement;
  private soundBtn!: HTMLButtonElement;
  private liveBtn!: HTMLButtonElement;

  private synth = new BlueprintSynth();
  private nodes: BlueprintNode[] = [];
  private nodeById = new Map<number, BlueprintNode>();
  private guides: GuideLine[] = [];
  private agents: AgentState[] = [];
  private rafId = 0;
  private dead = false;
  private finished = false;
  private speed = 1;
  private tour = false;
  private startAt = 0;
  private mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  private cleanups: Array<() => void> = [];
  private onDispose: () => void;

  constructor(onDispose: () => void) {
    this.onDispose = onDispose;
    this.host = document.createElement("div");
    this.host.id = "kyou-blueprint-swarm-host";
    this.host.setAttribute("aria-label", "多智能体页面蓝图重绘演示");
    this.shadow = this.host.attachShadow({ mode: "open" });
  }

  start(): void {
    const computed = getComputedStyle(document.documentElement);
    const skin = document.documentElement.dataset.skin ?? "ink";
    const isDark = skin === "ink";
    const bg = computed.getPropertyValue("--bg").trim() || (isDark ? "#08090c" : "#f5f2eb");
    const surface = computed.getPropertyValue("--surface").trim() || (isDark ? "#101217" : "#faf8f4");
    const text = computed.getPropertyValue("--text").trim() || (isDark ? "#ededed" : "#141311");
    const muted = computed.getPropertyValue("--text-muted").trim() || (isDark ? "#6b7280" : "#6b665c");
    const accent = computed.getPropertyValue("--primary").trim() || (isDark ? "#e5a742" : "#d13b27");
    const guideColor = isDark ? "rgba(229, 167, 66, 0.36)" : "rgba(209, 59, 39, 0.34)";
    const gridDot = isDark ? "rgba(255, 255, 255, 0.055)" : "rgba(20, 19, 17, 0.075)";

    const blueprint = scanDocumentBlueprint();
    this.nodes = blueprint.nodes;
    this.guides = blueprint.guides;
    for (const n of this.nodes) this.nodeById.set(n.id, n);

    this.shadow.innerHTML = `
      <style>
        :host {
          position: fixed;
          inset: 0;
          z-index: 2147483600;
          pointer-events: auto;
          font-family: ui-monospace, SFMono-Regular, "JetBrains Mono", Menlo, Consolas, monospace;
          color: ${text};
          user-select: none;
        }
        .veil {
          position: fixed;
          inset: 0;
          background-color: ${bg};
          background-image: radial-gradient(${gridDot} 1px, transparent 1px);
          background-size: 24px 24px;
          opacity: 0;
          transition: opacity 320ms cubic-bezier(0.22, 1, 0.36, 1);
          overflow: hidden;
        }
        .veil.is-on { opacity: 1; }
        .world {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          will-change: transform;
          pointer-events: none;
        }
        .node {
          position: absolute;
          box-sizing: border-box;
          overflow: hidden;
          pointer-events: none;
        }
        .node-media {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .node-text {
          white-space: normal;
          word-break: break-word;
          overflow: visible;
        }
        .caret {
          display: inline-block;
          width: 1.5px;
          height: 1em;
          vertical-align: -0.15em;
          margin-left: 1px;
          background: ${accent};
        }
        svg.layer {
          position: fixed;
          inset: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
          overflow: visible;
        }
        canvas.ruler-top {
          position: fixed;
          top: 0;
          left: ${RULER_SIZE}px;
          right: 0;
          height: ${RULER_SIZE}px;
          background: ${surface};
          border-bottom: 1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(20,19,17,0.16)"};
          z-index: 5;
        }
        canvas.ruler-left {
          position: fixed;
          top: ${RULER_SIZE}px;
          left: 0;
          bottom: 0;
          width: ${RULER_SIZE}px;
          background: ${surface};
          border-right: 1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(20,19,17,0.16)"};
          z-index: 5;
        }
        .ruler-corner {
          position: fixed;
          top: 0;
          left: 0;
          width: ${RULER_SIZE}px;
          height: ${RULER_SIZE}px;
          background: ${surface};
          border-right: 1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(20,19,17,0.16)"};
          border-bottom: 1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(20,19,17,0.16)"};
          display: grid;
          place-items: center;
          font-size: 9px;
          color: ${muted};
          z-index: 6;
        }
        .hud {
          position: fixed;
          left: 50%;
          bottom: 20px;
          transform: translateX(-50%);
          z-index: 20;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 7px 12px;
          border-radius: 6px;
          border: 1px solid ${isDark ? "rgba(255,255,255,0.16)" : "rgba(20,19,17,0.28)"};
          background: ${isDark ? "rgba(16, 18, 23, 0.9)" : "rgba(250, 248, 244, 0.92)"};
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          box-shadow: 0 18px 42px rgba(0, 0, 0, ${isDark ? "0.55" : "0.14"});
          font-size: 11.5px;
          white-space: nowrap;
          max-width: calc(100vw - 24px);
          overflow-x: auto;
        }
        .dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: ${accent};
          box-shadow: 0 0 8px ${accent};
          flex-shrink: 0;
        }
        .bar {
          width: 72px;
          height: 3px;
          border-radius: 2px;
          background: ${isDark ? "rgba(255,255,255,0.1)" : "rgba(20,19,17,0.12)"};
          overflow: hidden;
          flex-shrink: 0;
        }
        .bar > i {
          display: block;
          height: 100%;
          width: 0%;
          background: ${accent};
          transition: width 120ms linear;
        }
        .status {
          color: ${text};
          font-variant-numeric: tabular-nums;
        }
        .sep {
          width: 1px;
          height: 14px;
          background: ${isDark ? "rgba(255,255,255,0.12)" : "rgba(20,19,17,0.15)"};
          flex-shrink: 0;
        }
        button {
          appearance: none;
          border: 1px solid ${isDark ? "rgba(255,255,255,0.12)" : "rgba(20,19,17,0.18)"};
          background: transparent;
          color: ${text};
          font: inherit;
          font-size: 11px;
          padding: 3px 8px;
          border-radius: 4px;
          cursor: pointer;
          transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;
        }
        button:hover {
          border-color: ${accent};
          color: ${accent};
        }
        button.is-primary {
          background: ${accent};
          border-color: ${accent};
          color: ${isDark ? "#08090c" : "#ffffff"};
          font-weight: 600;
        }
        button.is-active {
          border-color: ${accent};
          color: ${accent};
        }
        .guide-line {
          stroke: ${guideColor};
          stroke-width: 1;
          stroke-dasharray: 4 4;
        }
      </style>
      <div class="veil" id="veil">
        <div class="ruler-corner">PX</div>
        <canvas class="ruler-top" id="ruler-top"></canvas>
        <canvas class="ruler-left" id="ruler-left"></canvas>
        <div class="world" id="stage"></div>
        <svg class="layer" id="wires"></svg>
        <svg class="layer" id="cursors"></svg>
        <div class="hud" role="region" aria-label="蓝图重绘控制台">
          <span class="dot"></span>
          <span class="status" id="status">蓝图采样中…</span>
          <span class="bar"><i id="progress"></i></span>
          <span class="sep"></span>
          <button type="button" id="btn-speed" title="切换构建倍速">1×</button>
          <button type="button" id="btn-tour" title="自动跟随滚动巡览">巡览</button>
          <button type="button" id="btn-sound" title="切换合成器音效 (M)">音效</button>
          <button type="button" id="btn-replay" hidden>重播</button>
          <button type="button" id="btn-live" class="is-primary">恢复实景 (Esc)</button>
        </div>
      </div>
    `;

    document.body.appendChild(this.host);

    const veil = this.shadow.getElementById("veil") as HTMLDivElement;
    this.stageEl = this.shadow.getElementById("stage") as HTMLDivElement;
    this.wireSvg = this.shadow.getElementById("wires") as unknown as SVGSVGElement;
    this.cursorSvg = this.shadow.getElementById("cursors") as unknown as SVGSVGElement;
    this.rulerTop = this.shadow.getElementById("ruler-top") as HTMLCanvasElement;
    this.rulerLeft = this.shadow.getElementById("ruler-left") as HTMLCanvasElement;
    this.statusEl = this.shadow.getElementById("status") as HTMLSpanElement;
    this.progressEl = this.shadow.getElementById("progress") as HTMLSpanElement;
    this.speedBtn = this.shadow.getElementById("btn-speed") as HTMLButtonElement;
    this.tourBtn = this.shadow.getElementById("btn-tour") as HTMLButtonElement;
    this.soundBtn = this.shadow.getElementById("btn-sound") as HTMLButtonElement;
    this.liveBtn = this.shadow.getElementById("btn-live") as HTMLButtonElement;
    const replayBtn = this.shadow.getElementById("btn-replay") as HTMLButtonElement;

    this.stageEl.style.height = `${blueprint.docH}px`;

    this.spawnAgents(isDark);
    this.bindEvents(veil, replayBtn, muted, isDark);
    this.drawRulers(muted, isDark);

    requestAnimationFrame(() => {
      veil.classList.add("is-on");
      this.startAt = performance.now();
      this.loop();
    });
  }

  private spawnAgents(isDark: boolean): void {
    const count = clamp(Math.round(window.innerWidth / 130), 6, 12);
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;

    for (let i = 0; i < count; i++) {
      const meta = AGENTS_ROSTER[i % AGENTS_ROSTER.length];
      const angle = (i / count) * Math.PI * 2;
      const g = document.createElementNS(SVG_NS, "g");

      const pathEl = document.createElementNS(SVG_NS, "path");
      pathEl.setAttribute("d", TOOL_PATHS.arrow);
      pathEl.setAttribute("fill", meta.color);
      pathEl.setAttribute("stroke", isDark ? "#08090c" : "#ffffff");
      pathEl.setAttribute("stroke-width", "1.4");
      pathEl.setAttribute("stroke-linejoin", "round");

      const badgeGroup = document.createElementNS(SVG_NS, "g");
      badgeGroup.setAttribute("transform", "translate(13, 14)");

      const badgeRect = document.createElementNS(SVG_NS, "rect");
      badgeRect.setAttribute("rx", "3");
      badgeRect.setAttribute("height", "16");
      badgeRect.setAttribute("width", `${meta.name.length * 6.6 + 10}`);
      badgeRect.setAttribute("fill", meta.color);

      const badgeText = document.createElementNS(SVG_NS, "text");
      badgeText.setAttribute("x", "5");
      badgeText.setAttribute("y", "11.5");
      badgeText.setAttribute("fill", "#08090c");
      badgeText.setAttribute("font-size", "9.5");
      badgeText.setAttribute("font-weight", "700");
      badgeText.setAttribute("font-family", "ui-monospace, monospace");
      badgeText.textContent = meta.name;

      badgeGroup.append(badgeRect, badgeText);
      g.append(pathEl, badgeGroup);
      this.cursorSvg.appendChild(g);

      this.agents.push({
        id: i,
        name: meta.name,
        color: meta.color,
        x: cx + Math.cos(angle) * 56,
        y: cy + Math.sin(angle) * 56,
        vx: 0,
        vy: 0,
        tool: "arrow",
        busy: false,
        label: meta.name,
        el: g,
        pathEl,
        badgeRect,
        badgeText,
      });
    }
  }

  private setAgentTool(agent: AgentState, tool: ToolMode, customBadge?: string): void {
    agent.tool = tool;
    agent.pathEl.setAttribute("d", TOOL_PATHS[tool]);
    if (tool === "cross" || tool === "ibeam") {
      agent.pathEl.setAttribute("fill", "none");
      agent.pathEl.setAttribute("stroke", agent.color);
      agent.pathEl.setAttribute("stroke-width", "1.8");
    } else {
      agent.pathEl.setAttribute("fill", agent.color);
      agent.pathEl.setAttribute("stroke", "#ffffff");
      agent.pathEl.setAttribute("stroke-width", "1.3");
    }
    const text = customBadge ?? agent.name;
    agent.badgeText.textContent = text;
    agent.badgeRect.setAttribute("width", `${Math.max(36, text.length * 6.4 + 10)}`);
  }

  private bindEvents(
    veil: HTMLDivElement,
    replayBtn: HTMLButtonElement,
    mutedColor: string,
    isDark: boolean,
  ): void {
    const unlockAudio = () => this.synth.unlock();
    window.addEventListener("pointerdown", unlockAudio, { once: true });

    const onPointerMove = (e: PointerEvent) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.drawRulers(mutedColor, isDark);
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const onWheel = (e: WheelEvent) => {
      this.tour = false;
      this.tourBtn.classList.remove("is-active");
      window.scrollBy({ top: e.deltaY, left: e.deltaX, behavior: "auto" });
      this.syncWorldScroll();
      this.drawRulers(mutedColor, isDark);
    };
    veil.addEventListener("wheel", onWheel, { passive: true });

    const onScroll = () => {
      this.syncWorldScroll();
      this.drawRulers(mutedColor, isDark);
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    const onResize = () => this.drawRulers(mutedColor, isDark);
    window.addEventListener("resize", onResize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        this.stop(true);
      } else if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        this.toggleSound();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    this.speedBtn.addEventListener("click", () => {
      this.synth.unlock();
      this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 4 : 1;
      this.speedBtn.textContent = `${this.speed}×`;
      this.speedBtn.classList.toggle("is-active", this.speed > 1);
    });

    this.tourBtn.addEventListener("click", () => {
      this.synth.unlock();
      this.tour = !this.tour;
      this.tourBtn.classList.toggle("is-active", this.tour);
    });

    this.soundBtn.addEventListener("click", () => {
      this.toggleSound();
    });

    this.liveBtn.addEventListener("click", () => this.stop(true));

    replayBtn.addEventListener("click", () => {
      this.stop(false);
      window.scrollTo({ top: 0, behavior: "auto" });
      window.setTimeout(() => startBlueprintSwarm(), 60);
    });

    this.cleanups.push(() => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("pointermove", onPointerMove);
      veil.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
    });
  }

  private toggleSound(): void {
    this.synth.muted = !this.synth.muted;
    if (!this.synth.muted) this.synth.unlock();
    this.soundBtn.textContent = this.synth.muted ? "静音" : "音效";
    this.soundBtn.classList.toggle("is-active", !this.synth.muted);
  }

  private syncWorldScroll(): void {
    this.stageEl.style.transform = `translate3d(${-window.scrollX}px, ${-window.scrollY}px, 0)`;
  }

  private drawRulers(mutedColor: string, isDark: boolean): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = Math.max(1, window.innerWidth - RULER_SIZE);
    const vh = Math.max(1, window.innerHeight - RULER_SIZE);

    this.rulerTop.width = Math.floor(vw * dpr);
    this.rulerTop.height = Math.floor(RULER_SIZE * dpr);
    const topCtx = this.rulerTop.getContext("2d");
    if (topCtx) {
      topCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      topCtx.clearRect(0, 0, vw, RULER_SIZE);
      topCtx.strokeStyle = isDark ? "rgba(255,255,255,0.22)" : "rgba(20,19,17,0.28)";
      topCtx.fillStyle = mutedColor;
      topCtx.font = "9px ui-monospace, monospace";

      const sx = window.scrollX;
      const start = Math.floor(sx / 20) * 20;
      topCtx.beginPath();
      for (let x = start; x < sx + vw; x += 20) {
        const px = x - sx - RULER_SIZE;
        if (px < 0) continue;
        const major = x % 100 === 0;
        topCtx.moveTo(px + 0.5, RULER_SIZE);
        topCtx.lineTo(px + 0.5, major ? 8 : 14);
        if (major) topCtx.fillText(`${x}`, px + 3, 10);
      }
      topCtx.stroke();

      // 鼠标 X 投影游标
      const mx = this.mouse.x - RULER_SIZE;
      if (mx >= 0) {
        topCtx.fillStyle = isDark ? "#e5a742" : "#d13b27";
        topCtx.fillRect(mx, 0, 1.5, RULER_SIZE);
      }
    }

    this.rulerLeft.width = Math.floor(RULER_SIZE * dpr);
    this.rulerLeft.height = Math.floor(vh * dpr);
    const leftCtx = this.rulerLeft.getContext("2d");
    if (leftCtx) {
      leftCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      leftCtx.clearRect(0, 0, RULER_SIZE, vh);
      leftCtx.strokeStyle = isDark ? "rgba(255,255,255,0.22)" : "rgba(20,19,17,0.28)";
      leftCtx.fillStyle = mutedColor;
      leftCtx.font = "8.5px ui-monospace, monospace";

      const sy = window.scrollY;
      const start = Math.floor(sy / 20) * 20;
      leftCtx.beginPath();
      for (let y = start; y < sy + vh; y += 20) {
        const py = y - sy - RULER_SIZE;
        if (py < 0) continue;
        const major = y % 100 === 0;
        leftCtx.moveTo(RULER_SIZE, py + 0.5);
        leftCtx.lineTo(major ? 8 : 14, py + 0.5);
        if (major) {
          leftCtx.save();
          leftCtx.translate(9, py + 3);
          leftCtx.rotate(Math.PI / 2);
          leftCtx.fillText(`${y}`, 0, 0);
          leftCtx.restore();
        }
      }
      leftCtx.stroke();

      const my = this.mouse.y - RULER_SIZE;
      if (my >= 0) {
        leftCtx.fillStyle = isDark ? "#e5a742" : "#d13b27";
        leftCtx.fillRect(0, my, RULER_SIZE, 1.5);
      }
    }
  }

  private waitMs(ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const scaled = Math.max(8, ms / this.speed);
      window.setTimeout(() => resolve(!this.dead), scaled);
    });
  }

  private moveAgentTo(agent: AgentState, targetDocX: number, targetDocY: number, durationMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      const startX = agent.x;
      const startY = agent.y;
      const curveBend = ((agent.id % 2 === 0 ? 1 : -1) * Math.min(38, Math.hypot(targetDocX - window.scrollX - startX, targetDocY - window.scrollY - startY) * 0.14));
      const t0 = performance.now();
      const total = Math.max(32, durationMs / this.speed);

      const step = (now: number) => {
        if (this.dead) {
          resolve(false);
          return;
        }
        const raw = clamp((now - t0) / total, 0, 1);
        const e = easeInOutCubic(raw);
        const destX = targetDocX - window.scrollX;
        const destY = targetDocY - window.scrollY;
        const arc = Math.sin(raw * Math.PI) * curveBend;
        agent.x = startX + (destX - startX) * e + arc * 0.35;
        agent.y = startY + (destY - startY) * e - arc * 0.25;

        if (raw < 1) {
          requestAnimationFrame(step);
        } else {
          agent.x = destX;
          agent.y = destY;
          resolve(true);
        }
      };

      requestAnimationFrame(step);
    });
  }

  private nextReadyTask(): { type: "guide"; item: GuideLine } | { type: "node"; item: BlueprintNode } | null {
    for (const g of this.guides) {
      if (!g.done && !g.claimed) {
        g.claimed = true;
        return { type: "guide", item: g };
      }
    }

    const viewTop = window.scrollY - 120;
    const viewBottom = window.scrollY + window.innerHeight + 280;

    const eligible = this.nodes.filter((n) => {
      if (n.done || n.claimed) return false;
      if (n.parentId !== null && !this.nodeById.get(n.parentId)?.done) return false;
      if (n.cloneFromId !== null && !this.nodeById.get(n.cloneFromId)?.done) return false;
      return true;
    });

    if (eligible.length === 0) return null;

    const inView = eligible.find((n) => n.rect.y + n.rect.h >= viewTop && n.rect.y <= viewBottom);
    const chosen = inView ?? eligible[0];
    chosen.claimed = true;
    return { type: "node", item: chosen };
  }

  private async runGuideTask(agent: AgentState, guide: GuideLine): Promise<void> {
    this.setAgentTool(agent, "guide");
    if (guide.axis === "x") {
      if (!(await this.moveAgentTo(agent, window.scrollX + RULER_SIZE, window.scrollY + 120, 220))) return;
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("class", "guide-line");
      this.wireSvg.appendChild(line);

      const t0 = performance.now();
      const dur = 260 / this.speed;
      await new Promise<void>((resolve) => {
        const anim = (now: number) => {
          if (this.dead) { resolve(); return; }
          const p = easeOutCubic(clamp((now - t0) / dur, 0, 1));
          const curDocX = RULER_SIZE + (guide.pos - RULER_SIZE) * p;
          agent.x = curDocX - window.scrollX;
          agent.y = 120;
          line.setAttribute("x1", `${agent.x}`);
          line.setAttribute("x2", `${agent.x}`);
          line.setAttribute("y1", `${RULER_SIZE}`);
          line.setAttribute("y2", `${window.innerHeight}`);
          if (p < 1) requestAnimationFrame(anim);
          else resolve();
        };
        requestAnimationFrame(anim);
      });

      this.synth.tick((agent.x / window.innerWidth) * 2 - 1, 1850, 0.02);
      window.setTimeout(() => line.remove(), 2200);
    } else {
      if (!(await this.moveAgentTo(agent, window.scrollX + 180, window.scrollY + RULER_SIZE, 220))) return;
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("class", "guide-line");
      this.wireSvg.appendChild(line);

      const t0 = performance.now();
      const dur = 240 / this.speed;
      await new Promise<void>((resolve) => {
        const anim = (now: number) => {
          if (this.dead) { resolve(); return; }
          const p = easeOutCubic(clamp((now - t0) / dur, 0, 1));
          const curDocY = window.scrollY + RULER_SIZE + (guide.pos - (window.scrollY + RULER_SIZE)) * p;
          agent.x = 180;
          agent.y = curDocY - window.scrollY;
          line.setAttribute("x1", `${RULER_SIZE}`);
          line.setAttribute("x2", `${window.innerWidth}`);
          line.setAttribute("y1", `${agent.y}`);
          line.setAttribute("y2", `${agent.y}`);
          if (p < 1) requestAnimationFrame(anim);
          else resolve();
        };
        requestAnimationFrame(anim);
      });
      this.synth.tick(0, 1650, 0.02);
      window.setTimeout(() => line.remove(), 2200);
    }

    guide.done = true;
    this.setAgentTool(agent, "arrow");
  }

  private async runNodeTask(agent: AgentState, node: BlueprintNode): Promise<void> {
    const { x, y, w, h } = node.rect;

    // 分支 A：同构卡片 Alt+Drag 复制与红色/琥珀间距测绘
    if (node.kind === "frame" && node.cloneFromId !== null && node.spacingFromClone) {
      const master = this.nodeById.get(node.cloneFromId)!;
      this.setAgentTool(agent, "dup", "⌥ COPY");
      if (!(await this.moveAgentTo(agent, master.rect.x + master.rect.w / 2, master.rect.y + master.rect.h / 2, 210))) return;
      this.synth.tick((agent.x / window.innerWidth) * 2 - 1, 1300, 0.016);

      const ghost = document.createElement("div");
      ghost.className = "node";
      ghost.style.cssText = `${node.cssText};left:${master.rect.x}px;top:${master.rect.y}px;width:${w}px;height:${h}px;outline:1.5px solid ${agent.color};opacity:0.88;`;
      this.stageEl.appendChild(ghost);

      const measureLine = document.createElementNS(SVG_NS, "line");
      measureLine.setAttribute("stroke", "#f24822");
      measureLine.setAttribute("stroke-width", "1.25");
      this.wireSvg.appendChild(measureLine);

      const dur = 290 / this.speed;
      const t0 = performance.now();
      const sp = node.spacingFromClone;
      await new Promise<void>((resolve) => {
        const anim = (now: number) => {
          if (this.dead) { resolve(); return; }
          const p = easeOutCubic(clamp((now - t0) / dur, 0, 1));
          const gx = master.rect.x + (x - master.rect.x) * p;
          const gy = master.rect.y + (y - master.rect.y) * p;
          ghost.style.left = `${gx}px`;
          ghost.style.top = `${gy}px`;
          agent.x = gx + w / 2 - window.scrollX;
          agent.y = gy + h / 2 - window.scrollY;

          measureLine.setAttribute("x1", `${sp.x1 - window.scrollX}`);
          measureLine.setAttribute("y1", `${sp.y1 - window.scrollY}`);
          measureLine.setAttribute("x2", `${(sp.axis === "x" ? gx : sp.x2) - window.scrollX}`);
          measureLine.setAttribute("y2", `${(sp.axis === "y" ? gy : sp.y2) - window.scrollY}`);
          this.setAgentTool(agent, "dup", `Δ ${sp.gap}px`);

          if (p < 1) requestAnimationFrame(anim);
          else resolve();
        };
        requestAnimationFrame(anim);
      });

      measureLine.remove();
      ghost.style.outline = "none";
      ghost.style.opacity = "1";
      node.nodeEl = ghost;
      node.done = true;
      this.synth.chime(agent.x / window.innerWidth, clamp((w * h) / 140_000, 0.1, 0.9));
      this.setAgentTool(agent, "arrow");
      return;
    }

    // 分支 B：结构框体或画布/配图（十字拉框 + 实时 W×H 尺寸标）
    if (node.kind === "frame" || node.kind === "media" || node.kind === "rule") {
      this.setAgentTool(agent, "cross");
      if (!(await this.moveAgentTo(agent, x, y, 220))) return;
      this.synth.tick((agent.x / window.innerWidth) * 2 - 1, 1500, 0.015);

      const wireRect = document.createElementNS(SVG_NS, "rect");
      wireRect.setAttribute("fill", `${agent.color}14`);
      wireRect.setAttribute("stroke", agent.color);
      wireRect.setAttribute("stroke-width", "1.25");
      this.wireSvg.appendChild(wireRect);

      const dur = clamp(Math.hypot(w, h) * 0.55, 160, 380) / this.speed;
      const t0 = performance.now();
      await new Promise<void>((resolve) => {
        const anim = (now: number) => {
          if (this.dead) { resolve(); return; }
          const p = easeOutCubic(clamp((now - t0) / dur, 0, 1));
          const cw = Math.max(1, Math.round(w * p));
          const ch = Math.max(1, Math.round(h * p));
          const vx = x - window.scrollX;
          const vy = y - window.scrollY;
          wireRect.setAttribute("x", `${vx}`);
          wireRect.setAttribute("y", `${vy}`);
          wireRect.setAttribute("width", `${cw}`);
          wireRect.setAttribute("height", `${ch}`);
          agent.x = vx + cw;
          agent.y = vy + ch;
          this.setAgentTool(agent, "cross", `${cw}×${ch}`);
          if (p < 1) requestAnimationFrame(anim);
          else resolve();
        };
        requestAnimationFrame(anim);
      });

      const el = document.createElement("div");
      el.className = "node";
      el.style.cssText = `${node.cssText};left:${x}px;top:${y}px;width:${w}px;height:${h}px;`;

      if (node.kind === "media" && node.mediaSrc) {
        const img = document.createElement("img");
        img.className = "node-media";
        img.src = node.mediaSrc;
        img.alt = "";
        img.style.clipPath = "inset(0 0 100% 0)";
        img.style.transition = `clip-path ${Math.round(280 / this.speed)}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        el.appendChild(img);
        this.stageEl.appendChild(el);
        requestAnimationFrame(() => {
          img.style.clipPath = "inset(0 0 0% 0)";
        });
      } else {
        el.style.opacity = "0";
        el.style.transition = "opacity 180ms ease";
        this.stageEl.appendChild(el);
        requestAnimationFrame(() => {
          el.style.opacity = "1";
        });
      }

      wireRect.remove();
      node.nodeEl = el;
      node.done = true;
      this.synth.chime(agent.x / window.innerWidth, clamp((w * h) / 180_000, 0.05, 0.95));
      this.setAgentTool(agent, "arrow");
      return;
    }

    // 分支 C：排版文字流（I-Beam 光标逐词流式键入 + 闪烁光标）
    if (node.kind === "text" && node.text) {
      this.setAgentTool(agent, "ibeam");
      if (!(await this.moveAgentTo(agent, x + 4, y + Math.min(14, h / 2), 190))) return;

      const el = document.createElement("div");
      el.className = "node node-text";
      el.style.cssText = `${node.cssText};left:${x}px;top:${y}px;width:${w + 6}px;min-height:${h}px;`;
      const span = document.createElement("span");
      const caret = document.createElement("i");
      caret.className = "caret";
      el.append(span, caret);
      this.stageEl.appendChild(el);

      const content = node.text;
      const steps = clamp(Math.ceil(content.length / 3), 4, 22);
      for (let step = 1; step <= steps; step++) {
        if (this.dead) return;
        const sliceLen = Math.ceil((content.length * step) / steps);
        span.textContent = content.slice(0, sliceLen);
        const progressRatio = step / steps;
        agent.x = x - window.scrollX + Math.min(w, progressRatio * Math.min(w, content.length * 9));
        agent.y = y - window.scrollY + Math.min(h - 4, 14);
        if (step % 2 === 1) {
          this.synth.tick((agent.x / window.innerWidth) * 2 - 1, 950 + (step % 5) * 90, 0.011);
        }
        if (!(await this.waitMs(22))) return;
      }

      caret.remove();
      node.nodeEl = el;
      node.done = true;
      this.setAgentTool(agent, "arrow");
    }
  }

  private dispatchWorkers(): void {
    for (const agent of this.agents) {
      if (agent.busy || this.dead || this.finished) continue;
      const task = this.nextReadyTask();
      if (!task) continue;

      agent.busy = true;
      const runner =
        task.type === "guide"
          ? this.runGuideTask(agent, task.item)
          : this.runNodeTask(agent, task.item);

      runner
        .catch(() => undefined)
        .finally(() => {
          agent.busy = false;
        });
    }
  }

  private updateIdleFlock(now: number): void {
    for (const agent of this.agents) {
      if (!agent.busy) {
        const orbitAngle = now * 0.0014 + (agent.id / this.agents.length) * Math.PI * 2;
        const radius = this.finished ? 52 + (agent.id % 3) * 18 : 78;
        const tx = this.mouse.x + Math.cos(orbitAngle) * radius;
        const ty = this.mouse.y + Math.sin(orbitAngle) * radius;
        agent.vx = (agent.vx + (tx - agent.x) * 0.035) * 0.82;
        agent.vy = (agent.vy + (ty - agent.y) * 0.035) * 0.82;
        agent.x += agent.vx;
        agent.y += agent.vy;
      }
      agent.el.setAttribute("transform", `translate(${agent.x.toFixed(1)}, ${agent.y.toFixed(1)})`);
    }
  }

  private loop = (): void => {
    if (this.dead) return;
    const now = performance.now();

    this.syncWorldScroll();
    this.dispatchWorkers();
    this.updateIdleFlock(now);

    const total = this.nodes.length + this.guides.length;
    const doneCount =
      this.nodes.filter((n) => n.done).length + this.guides.filter((g) => g.done).length;
    const pct = total > 0 ? Math.round((doneCount / total) * 100) : 100;
    this.progressEl.style.width = `${pct}%`;

    if (this.tour && !this.finished) {
      const pending = this.nodes.find((n) => !n.done);
      if (pending && pending.rect.y > window.scrollY + window.innerHeight * 0.72) {
        window.scrollBy({ top: 3.5 * this.speed, behavior: "auto" });
      }
    }

    if (!this.finished && doneCount >= total && this.agents.every((a) => !a.busy)) {
      this.finished = true;
      const elapsed = ((now - this.startAt) / 1000).toFixed(1);
      this.statusEl.textContent = `${this.agents.length} 智能体重构完成 · ${elapsed}s`;
      const replayBtn = this.shadow.getElementById("btn-replay") as HTMLButtonElement | null;
      if (replayBtn) replayBtn.hidden = false;
      this.tour = false;
      this.tourBtn.classList.remove("is-active");
      this.synth.finale();
    } else if (!this.finished) {
      const activeCount = this.agents.filter((a) => a.busy).length;
      this.statusEl.textContent = `${activeCount} 智能体重绘中 · ${pct}%`;
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  stop(fadeReveal: boolean): void {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.rafId);
    for (const fn of this.cleanups) fn();
    this.synth.close();

    const veil = this.shadow.getElementById("veil");
    if (fadeReveal && veil) {
      veil.classList.remove("is-on");
      window.setTimeout(() => {
        this.host.remove();
        this.onDispose();
      }, 320);
    } else {
      this.host.remove();
      this.onDispose();
    }
  }
}

let activeSession: BlueprintSession | null = null;

export const startBlueprintSwarm = (): void => {
  if (typeof window === "undefined") return;
  if (activeSession) return;
  const session = new BlueprintSession(() => {
    if (activeSession === session) activeSession = null;
  });
  activeSession = session;
  session.start();
};

export const stopBlueprintSwarm = (): void => {
  activeSession?.stop(true);
};

export const toggleBlueprintSwarm = (): void => {
  if (activeSession) {
    activeSession.stop(true);
  } else {
    startBlueprintSwarm();
  }
};
