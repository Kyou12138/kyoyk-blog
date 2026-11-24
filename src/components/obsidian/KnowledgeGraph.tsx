"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./home-hero.module.css";

export type GraphPost = {
  title: string;
  href: string;
  tags: string[];
  publishedAt?: string | null;
  minutes?: number | null;
};

type Node = {
  id: string;
  kind: "tag" | "post";
  label: string;
  href: string;
  count?: number;
  rank?: number;
  minutes?: number | null;
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  orbitSpeed: number;
  visAlpha: number;
};

type Stardust = {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
};

type PulseRing = {
  node: Node;
  progress: number;
  accent: string;
};

type TooltipState = {
  node: Node;
  x: number;
  y: number;
  cw: number;
  ch: number;
  links: number;
  bearing: number;
};

const TAG_COLOR = "#e5a742";
const TAG_CORE = "#241b0d";
const POST_COLOR = "#93c5fd";
const POST_LIT = "#ffffff";

export default function KnowledgeGraph({ posts }: { posts: GraphPost[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !container || !ctx) return;

    // ---- 1. 统计与节点构建（黄金角螺旋确定性排布） ----
    const tagCounts = new Map<string, number>();
    posts.forEach((p) => p.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)));

    const sortedTags = [...tagCounts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );

    const nodes: Node[] = [];
    const index = new Map<string, Node>();
    let seedIdx = 0;

    const add = (
      n: Omit<Node, "x" | "y" | "vx" | "vy" | "phase" | "orbitSpeed" | "visAlpha">,
    ) => {
      const i = seedIdx++;
      const angle = i * 2.39996323;
      const rad = Math.sqrt(i + 1) * 23;
      const node: Node = {
        ...n,
        x: Math.cos(angle) * rad,
        y: Math.sin(angle) * rad,
        vx: 0,
        vy: 0,
        phase: (i * 1.73) % (Math.PI * 2),
        orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.003 + (i % 5) * 0.0008),
        visAlpha: 1,
      };
      nodes.push(node);
      index.set(node.id, node);
    };

    sortedTags.forEach(([tag, count], rank) => {
      add({
        id: `t:${tag}`,
        kind: "tag",
        label: tag,
        href: `/blog/tags/${encodeURIComponent(tag)}`,
        count,
        rank,
        r: Math.max(9, Math.min(18, 7 + Math.sqrt(count) * 2.5)),
      });
    });

    posts.forEach((p) => {
      add({
        id: `p:${p.href}`,
        kind: "post",
        label: p.title,
        href: p.href,
        minutes: p.minutes,
        r: 3.8,
      });
    });

    const links = posts.flatMap((p) =>
      p.tags
        .map((t) => [index.get(`p:${p.href}`)!, index.get(`t:${t}`)!] as const)
        .filter(([a, b]) => a && b),
    );

    const neighbors = new Map<Node, Set<Node>>(nodes.map((n) => [n, new Set()]));
    links.forEach(([a, b]) => {
      neighbors.get(a)!.add(b);
      neighbors.get(b)!.add(a);
    });

    // 确定性背景微星，避免切页跳变
    const stardust: Stardust[] = Array.from({ length: 45 }, (_, i) => {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233 + 1.7) * 24634.6345;
      const fx = s1 - Math.floor(s1);
      const fy = s2 - Math.floor(s2);
      return {
        x: (fx - 0.5) * 500,
        y: (fy - 0.5) * 500,
        size: 0.75 + (i % 4) * 0.32,
        phase: (i * 0.91) % (Math.PI * 2),
        speed: 0.007 + (i % 5) * 0.0022,
      };
    });

    // ---- 2. 弹簧力导向求解器（首帧预平衡 + 拖拽实时牵引） ----
    const stepPhysics = (alpha = 1, pinned: Node | null = null) => {
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = Math.max(dx * dx + dy * dy, 44);
          const f = ((a.kind === "tag" && b.kind === "tag" ? 3100 : 620) / d2) * alpha;
          const d = Math.sqrt(d2);
          if (a !== pinned) {
            a.vx += (dx / d) * f;
            a.vy += (dy / d) * f;
          }
          if (b !== pinned) {
            b.vx -= (dx / d) * f;
            b.vy -= (dy / d) * f;
          }
        }
      }
      for (const [p, tg] of links) {
        const dx = tg.x - p.x;
        const dy = tg.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const f = (d - 52) * 0.025 * alpha;
        if (p !== pinned) {
          p.vx += (dx / d) * f;
          p.vy += (dy / d) * f;
        }
        if (tg !== pinned) {
          tg.vx -= (dx / d) * f * 0.3;
          tg.vy -= (dy / d) * f * 0.3;
        }
      }
      for (const n of nodes) {
        if (n === pinned) continue;
        n.vx -= n.x * 0.0046 * alpha;
        n.vy -= n.y * 0.0046 * alpha;
        n.vx *= 0.81;
        n.vy *= 0.81;
        n.x += n.vx;
        n.y += n.vy;
      }
    };
    for (let i = 0; i < 420; i++) stepPhysics(1, null);

    // ---- 3. 尺寸与分辨率管理 ----
    let w = 0;
    let h = 0;
    let scale = 1;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const extent = Math.max(...nodes.map((n) => Math.max(Math.abs(n.x), Math.abs(n.y)) + n.r)) || 1;
      const padding = w < 500 ? 58 : 42;
      scale = Math.min(w, h) / 2 / (extent + padding);
    };
    resize();

    const monoFont = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "monospace";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let hoverNode: Node | null = null;
    let dragNode: Node | null = null;
    let isDragging = false;
    let simEnergy = 0;
    let pointerX = -9999;
    let pointerY = -9999;
    let t = 0;
    const pulses: PulseRing[] = [];

    const spawnPulse = (node: Node) => {
      if (reduced) return;
      if (pulses.length > 5) pulses.shift();
      pulses.push({
        node,
        progress: 0,
        accent: node.kind === "tag" ? "229, 167, 66" : "147, 197, 253",
      });
    };

    const pos = (n: Node) => {
      if (n === dragNode && pointerX > -999) {
        return { x: pointerX, y: pointerY };
      }

      const drift = reduced ? 0 : n.kind === "post" ? 2.2 : 1.15;
      let bx = w / 2 + n.x * scale + Math.sin(t + n.phase) * drift;
      let by = h / 2 + n.y * scale + Math.cos(t * 0.8 + n.phase) * drift;

      if (!reduced && pointerX > 0 && !dragNode) {
        const dx = pointerX - bx;
        const dy = pointerY - by;
        const dist = Math.hypot(dx, dy);
        if (dist > 0 && dist < 110) {
          const pull = (1 - dist / 110) * 4.0;
          bx += (dx / dist) * pull;
          by += (dy / dist) * pull;
        }
      }

      return { x: bx, y: by };
    };

    const bearingDeg = (x: number, y: number): number => {
      const deg = (Math.atan2(y - h / 2, x - w / 2) * 180) / Math.PI;
      return Math.round((deg + 360) % 360);
    };

    // ---- 4. 渲染核心循环 ----
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;

      // (A) 宇宙背景微光星云
      const bgGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.48);
      bgGlow.addColorStop(0, "rgba(229, 167, 66, 0.05)");
      bgGlow.addColorStop(0.65, "rgba(6, 182, 212, 0.015)");
      bgGlow.addColorStop(1, "transparent");
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, w, h);

      // (B) 观测仪同心刻度环与方位刻线 (Observatory Reticles)
      const maxR = Math.min(w, h) * 0.44;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.032)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 8]);
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.45, 0, Math.PI * 2);
      ctx.moveTo(cx + maxR * 0.85, cy);
      ctx.arc(cx, cy, maxR * 0.85, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "rgba(229, 167, 66, 0.09)";
      ctx.beginPath();
      for (let deg = 0; deg < 360; deg += 30) {
        const rad = (deg * Math.PI) / 180;
        const rOuter = maxR * 0.85;
        const rInner = rOuter - (deg % 90 === 0 ? 6 : 3);
        ctx.moveTo(cx + Math.cos(rad) * rInner, cy + Math.sin(rad) * rInner);
        ctx.lineTo(cx + Math.cos(rad) * rOuter, cy + Math.sin(rad) * rOuter);
      }
      ctx.stroke();

      // (C) 漂浮背景微尘星团
      for (const star of stardust) {
        const sx = cx + star.x + Math.sin(t * star.speed + star.phase) * 14;
        const sy = cy + star.y + Math.cos(t * star.speed + star.phase) * 14;
        const alpha = 0.12 + 0.26 * Math.sin(t * star.speed * 2 + star.phase);

        ctx.fillStyle = `rgba(200, 225, 255, ${Math.max(0, alpha)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, star.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // (D) 鼠标光芒透镜
      if (pointerX > 0 && !reduced) {
        const cursorGlow = ctx.createRadialGradient(pointerX, pointerY, 0, pointerX, pointerY, 135);
        cursorGlow.addColorStop(0, "rgba(229, 167, 66, 0.045)");
        cursorGlow.addColorStop(1, "transparent");
        ctx.fillStyle = cursorGlow;
        ctx.fillRect(0, 0, w, h);
      }

      const focusNode = dragNode ?? hoverNode;
      const activeSet = focusNode ? new Set([focusNode, ...neighbors.get(focusNode)!]) : null;

      for (const n of nodes) {
        const target = !activeSet || activeSet.has(n) ? 1 : 0.14;
        n.visAlpha += (target - n.visAlpha) * (reduced ? 1 : 0.2);
      }

      // 锁定节点极坐标测距虚线
      if (focusNode) {
        const fp = pos(focusNode);
        ctx.save();
        ctx.setLineDash([2, 5]);
        ctx.strokeStyle = "rgba(229, 167, 66, 0.18)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(fp.x, fp.y);
        ctx.stroke();
        ctx.restore();
      }

      // (E) 绘制神经连线 & 流动数据光子 (Photons)
      for (let i = 0; i < links.length; i++) {
        const [p, tg] = links[i];
        const isConnected = Boolean(focusNode && (p === focusNode || tg === focusNode));
        const a = pos(p);
        const b = pos(tg);

        if (isConnected) {
          ctx.shadowColor = "rgba(229, 167, 66, 0.8)";
          ctx.shadowBlur = 10;
          ctx.strokeStyle = "rgba(229, 167, 66, 0.88)";
          ctx.lineWidth = 1.75;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.shadowBlur = 0;
        } else {
          ctx.strokeStyle = activeSet ? "rgba(255, 255, 255, 0.025)" : "rgba(255, 255, 255, 0.075)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }

        if (!reduced && (!activeSet || isConnected)) {
          const photonSpeed = isConnected ? 0.011 : 0.005 + (i % 5) * 0.0018;
          const progress = (t * photonSpeed * 60 + i * 0.17) % 1.0;
          const px = a.x + (b.x - a.x) * progress;
          const py = a.y + (b.y - a.y) * progress;

          ctx.fillStyle = isConnected ? "#ffffff" : "rgba(229, 167, 66, 0.62)";
          ctx.shadowColor = isConnected ? "rgba(255, 255, 255, 0.9)" : "rgba(229, 167, 66, 0.55)";
          ctx.shadowBlur = isConnected ? 6 : 3;
          ctx.beginPath();
          ctx.arc(px, py, isConnected ? 2 : 1.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }

      // (E.2) 阻尼声呐脉冲环
      for (let i = pulses.length - 1; i >= 0; i--) {
        const pulse = pulses[i];
        pulse.progress += 0.028;
        if (pulse.progress >= 1) {
          pulses.splice(i, 1);
          continue;
        }
        const { x, y } = pos(pulse.node);
        const ease = 1 - (1 - pulse.progress) ** 3;
        const radius = pulse.node.r + 3 + ease * 26;
        const alpha = (1 - pulse.progress) * 0.55;
        ctx.strokeStyle = `rgba(${pulse.accent}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // (F.1) 先绘制笔记星宿（保证标签枢纽与胶囊在顶层清晰可读）
      for (const n of nodes) {
        if (n.kind !== "post") continue;
        const { x, y } = pos(n);
        const isHovered = n === focusNode;
        const isLit = activeSet ? activeSet.has(n) : false;

        ctx.globalAlpha = n.visAlpha;

        const pulse = reduced ? 1 : 0.75 + 0.25 * Math.sin(t * 1.8 + n.phase);
        const starR = isHovered ? n.r + 2.8 : n.r * pulse;

        if (isHovered || isLit) {
          ctx.shadowColor = "rgba(147, 197, 253, 0.95)";
          ctx.shadowBlur = isHovered ? 16 : 8;
          ctx.fillStyle = POST_LIT;
        } else {
          ctx.shadowColor = "rgba(147, 197, 253, 0.3)";
          ctx.shadowBlur = 4;
          ctx.fillStyle = POST_COLOR;
        }

        ctx.beginPath();
        ctx.arc(x, y, starR, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        if (isHovered) {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.82)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, starR + 4.5, 0, Math.PI * 2);
          ctx.moveTo(x - starR - 8, y);
          ctx.lineTo(x - starR - 2.5, y);
          ctx.moveTo(x + starR + 2.5, y);
          ctx.lineTo(x + starR + 8, y);
          ctx.moveTo(x, y - starR - 8);
          ctx.lineTo(x, y - starR - 2.5);
          ctx.moveTo(x, y + starR + 2.5);
          ctx.lineTo(x, y + starR + 8);
          ctx.stroke();
        }
      }

      // (F.2) 再绘制标签引力枢纽 + 防重叠边界夹紧胶囊
      const maxVisibleLabels = w < 480 ? 8 : 13;
      const tagCoords = nodes
        .filter((n) => n.kind === "tag")
        .map((n) => ({ node: n, ...pos(n) }));
      const placedPills: Array<{ x1: number; y1: number; x2: number; y2: number }> = [
        { x1: 0, y1: 0, x2: 215, y2: 34 },
        { x1: w - 220, y1: h - 34, x2: w, y2: h },
      ];

      for (const { node: n, x, y } of tagCoords) {
        const isHovered = n === focusNode;
        const isLit = activeSet ? activeSet.has(n) : false;

        ctx.globalAlpha = n.visAlpha;

        const glowR = n.r * (isHovered ? 2.6 : 2.1);
        const corona = ctx.createRadialGradient(x, y, n.r * 0.4, x, y, glowR);
        corona.addColorStop(0, isHovered ? "rgba(229, 167, 66, 0.45)" : "rgba(229, 167, 66, 0.18)");
        corona.addColorStop(1, "transparent");
        ctx.fillStyle = corona;
        ctx.beginPath();
        ctx.arc(x, y, glowR, 0, Math.PI * 2);
        ctx.fill();

        if (!reduced) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(t * n.orbitSpeed * 10);
          ctx.strokeStyle = isHovered || isLit ? "rgba(229, 167, 66, 0.82)" : "rgba(229, 167, 66, 0.34)";
          ctx.lineWidth = 1.2;
          ctx.setLineDash([2, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, n.r + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        ctx.shadowColor = TAG_COLOR;
        ctx.shadowBlur = isHovered ? 16 : 8;
        ctx.beginPath();
        ctx.arc(x, y, isHovered ? n.r + 2 : n.r, 0, Math.PI * 2);
        ctx.fillStyle = TAG_CORE;
        ctx.fill();
        ctx.strokeStyle = isHovered ? "#fff" : TAG_COLOR;
        ctx.lineWidth = isHovered ? 2.2 : 1.6;
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = isHovered ? "#ffffff" : TAG_COLOR;
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();

        const showLabel =
          isHovered || isLit || (!activeSet && (n.rank ?? 99) < maxVisibleLabels);

        if (showLabel) {
          const countStr = `${n.count ?? 1}`;
          ctx.font = `600 11px ${monoFont}, monospace`;
          const textW = ctx.measureText(n.label).width;
          const countW = ctx.measureText(countStr).width;
          const capW = textW + countW + 20;
          const capH = 22;
          const capX = Math.max(8, Math.min(w - capW - 8, x - capW / 2));
          const capY = Math.max(8, y - n.r - 24);
          const box = { x1: capX - 3, y1: capY - 2, x2: capX + capW + 3, y2: capY + capH + 2 };

          const collidesPill = placedPills.some(
            (b) => box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1,
          );
          const collidesRing = tagCoords.some(
            (o) =>
              o.node !== n &&
              box.x1 < o.x + o.node.r + 2 &&
              box.x2 > o.x - o.node.r - 2 &&
              box.y1 < o.y + o.node.r + 2 &&
              box.y2 > o.y - o.node.r - 2,
          );

          if (isHovered || (!collidesPill && !collidesRing)) {
            placedPills.push(box);

            ctx.fillStyle = "rgba(10, 12, 16, 0.9)";
            ctx.strokeStyle = isHovered
              ? "rgba(229, 167, 66, 0.9)"
              : isLit
                ? "rgba(229, 167, 66, 0.5)"
                : "rgba(229, 167, 66, 0.22)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(capX, capY, capW, capH, 4);
            ctx.fill();
            ctx.stroke();

            ctx.textAlign = "left";
            ctx.textBaseline = "alphabetic";
            ctx.fillStyle = isHovered ? "#fff" : TAG_COLOR;
            ctx.fillText(n.label, capX + 8, capY + 15);

            ctx.fillStyle = isHovered ? TAG_COLOR : "rgba(255, 255, 255, 0.45)";
            ctx.fillText(countStr, capX + textW + 12, capY + 15);
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    let raf = 0;
    const loop = () => {
      t += 0.016;

      if (dragNode && pointerX > -999) {
        dragNode.vx = 0;
        dragNode.vy = 0;
        dragNode.x = (pointerX - w / 2) / scale;
        dragNode.y = (pointerY - h / 2) / scale;
        simEnergy = 0.65;
      }

      if (simEnergy > 0.01) {
        stepPhysics(simEnergy, dragNode);
        if (!dragNode) simEnergy *= 0.93;
      }

      draw();
      raf = requestAnimationFrame(loop);
    };

    if (reduced) draw();
    else raf = requestAnimationFrame(loop);

    // ---- 5. 触控与鼠标物理拾取 ----
    const pickNode = (clientX: number, clientY: number): Node | null => {
      const rect = canvas.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;

      let best: Node | null = null;
      let bestDist = Infinity;

      for (const n of nodes) {
        const { x, y } = pos(n);
        const d = Math.hypot(x - mx, y - my);
        const hitRadius = n.kind === "tag" ? Math.max(n.r + 14, 26) : Math.max(n.r + 10, 16);
        if (d < hitRadius && d < bestDist) {
          best = n;
          bestDist = d;
        }
      }
      return best;
    };

    const emitTooltip = (node: Node, x: number, y: number) => {
      setTooltip({
        node,
        x,
        y,
        cw: w,
        ch: h,
        links: neighbors.get(node)?.size ?? 0,
        bearing: bearingDeg(x, y),
      });
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = e.clientX - rect.left;
      pointerY = e.clientY - rect.top;

      if (isDragging && dragNode) {
        canvas.style.cursor = "grabbing";
        emitTooltip(dragNode, pointerX, pointerY);
        if (reduced) draw();
        return;
      }

      const hit = pickNode(e.clientX, e.clientY);
      if (hit && hit !== hoverNode) {
        spawnPulse(hit);
      }
      hoverNode = hit;
      canvas.style.cursor = hit ? "grab" : "default";

      if (hit) {
        const { x, y } = pos(hit);
        emitTooltip(hit, x, y);
      } else {
        setTooltip(null);
      }
      if (reduced) draw();
    };

    let dragStartX = 0;
    let dragStartY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      const hit = pickNode(e.clientX, e.clientY);
      if (hit) {
        const rect = canvas.getBoundingClientRect();
        pointerX = e.clientX - rect.left;
        pointerY = e.clientY - rect.top;
        dragNode = hit;
        isDragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        canvas.style.cursor = "grabbing";
        canvas.setPointerCapture(e.pointerId);
        spawnPulse(hit);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (isDragging && dragNode) {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
        const dragDist = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
        const released = dragNode;
        isDragging = false;
        dragNode = null;
        canvas.style.cursor = hoverNode ? "grab" : "default";
        spawnPulse(released);
        if (dragDist < 6) {
          router.push(released.href);
        }
      }
    };

    const handlePointerLeave = () => {
      if (isDragging) return;
      hoverNode = null;
      setTooltip(null);
      pointerX = -9999;
      pointerY = -9999;
      if (reduced) draw();
    };

    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointerup", handlePointerUp);
    canvas.addEventListener("pointercancel", handlePointerUp);
    canvas.addEventListener("pointerleave", handlePointerLeave);
    window.addEventListener("resize", resize);

    let inViewport = true;

    const updateLoop = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && inViewport && !reduced) {
        raf = requestAnimationFrame(loop);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        inViewport = Boolean(entries[0]?.isIntersecting);
        updateLoop();
      },
      { threshold: 0.05 },
    );
    observer.observe(container);

    const onVisible = () => updateLoop();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointercancel", handlePointerUp);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [posts, router]);

  const flipX = tooltip ? tooltip.x > tooltip.cw * 0.52 : false;
  const flipY = tooltip ? tooltip.y > tooltip.ch * 0.62 : false;

  return (
    <div ref={containerRef} className={styles.graphWrap}>
      {/* 观测台取景框角标 */}
      <span className={styles.reticleTL} aria-hidden="true" />
      <span className={styles.reticleTR} aria-hidden="true" />
      <span className={styles.reticleBL} aria-hidden="true" />
      <span className={styles.reticleBR} aria-hidden="true" />

      {/* 顶部遥测状态 */}
      <div className={styles.graphHudTop}>
        <span className={styles.graphHudDot} />
        <span>KNOWLEDGE MATRIX // {posts.length} NODES</span>
      </div>

      {/* 底部操作与实时方位遥测指引 */}
      <div className={styles.graphHudBottom}>
        <span>
          {tooltip
            ? `AZ ${String(tooltip.bearing).padStart(3, "0")}° · LINKS ${String(tooltip.links).padStart(2, "0")}`
            : "DRAG TO SIMULATE · CLICK TO ENTER"}
        </span>
      </div>

      {/* 核心画布 */}
      <canvas
        ref={canvasRef}
        className={styles.graphCanvas}
        role="img"
        aria-label={`知识图谱：${posts.length} 篇笔记与主题拓扑`}
      />

      {/* 毛玻璃 HUD 悬浮指示卡 */}
      {tooltip && (
        <div
          className={styles.graphTooltip}
          style={{
            left: `${tooltip.x}px`,
            top: `${tooltip.y}px`,
            transform: `translate(${flipX ? "calc(-100% - 14px)" : "14px"}, ${
              flipY ? "calc(-100% - 14px)" : "14px"
            })`,
          }}
        >
          {tooltip.node.kind === "post" ? (
            <>
              <div className={styles.tooltipBadge}>NOTE // 技术笔记</div>
              <div className={styles.tooltipTitle}>{tooltip.node.label}</div>
              <div className={styles.tooltipMeta}>
                {tooltip.node.minutes ? (
                  <span>{tooltip.node.minutes} min read</span>
                ) : (
                  <span>全文字</span>
                )}
                <span className={styles.tooltipAction}>点击阅读 ➔</span>
              </div>
            </>
          ) : (
            <>
              <div className={styles.tooltipBadge}>CLUSTER // 知识领域</div>
              <div className={styles.tooltipTitle}>{tooltip.node.label}</div>
              <div className={styles.tooltipMeta}>
                <span>{tooltip.node.count} 篇归档笔记</span>
                <span className={styles.tooltipAction}>查看标签 ➔</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
