"use client";

import { useEffect } from "react";

const SELECTOR = "[data-spotlight], .matrix-card, .arch-card, .post-card, .probe__server, .not-found__card";
const PROXIMITY_PX = 140;

/**
 * 邻近光学聚光与 1px 镜面折射边框（Proximity Specular Spotlight）。
 * 仅在精细指针设备与非减弱动画偏好下激活，相邻卡片提前感应微光边缘。
 */
export default function SpotlightEffect() {
  useEffect(() => {
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia("(pointer: fine)").matches
    ) {
      return;
    }

    let rafId = 0;

    const onMouseMove = (event: MouseEvent) => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const cards = document.querySelectorAll<HTMLElement>(SELECTOR);
        if (cards.length === 0) return;

        const mx = event.clientX;
        const my = event.clientY;

        cards.forEach((card) => {
          const rect = card.getBoundingClientRect();
          const x = mx - rect.left;
          const y = my - rect.top;

          if (
            x >= -PROXIMITY_PX &&
            x <= rect.width + PROXIMITY_PX &&
            y >= -PROXIMITY_PX &&
            y <= rect.height + PROXIMITY_PX
          ) {
            card.style.setProperty("--mouse-x", `${Math.round(x)}px`);
            card.style.setProperty("--mouse-y", `${Math.round(y)}px`);
            card.style.setProperty("--spot-active", "1");
          } else if (card.style.getPropertyValue("--spot-active") === "1") {
            card.style.setProperty("--spot-active", "0");
          }
        });
      });
    };

    const clearAll = () => {
      document.querySelectorAll<HTMLElement>(SELECTOR).forEach((card) => {
        card.style.setProperty("--spot-active", "0");
      });
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    document.addEventListener("mouseleave", clearAll);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseleave", clearAll);
    };
  }, []);

  return null;
}
