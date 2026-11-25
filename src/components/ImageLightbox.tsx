"use client";

import { useEffect, useRef, useState } from "react";

type LightboxTarget = {
  src: string;
  alt: string;
};

/**
 * 正文配图原位高清检视灯箱（基于原生 <dialog>，零外部依赖）。
 * 自动跳过尺寸过小的内联徽章图标，支持 Esc 与点击背景关闭。
 */
export default function ImageLightbox() {
  const [target, setTarget] = useState<LightboxTarget | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const prose = document.querySelector<HTMLElement>(".article .prose");
    if (!prose) return;

    const markInteractive = () => {
      prose.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
        if (img.naturalWidth > 0 && img.naturalWidth < 96 && img.naturalHeight < 96) return;
        img.dataset.zoomable = "1";
      });
    };

    markInteractive();
    prose.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
      if (!img.complete) img.addEventListener("load", markInteractive, { once: true });
    });

    const onClick = (event: MouseEvent) => {
      const el = event.target;
      if (!(el instanceof HTMLImageElement)) return;
      if (el.closest("a")) return;
      if (el.naturalWidth > 0 && el.naturalWidth < 96 && el.naturalHeight < 96) return;

      const src = el.currentSrc || el.getAttribute("src") || "";
      if (!src) return;
      setTarget({ src, alt: el.alt.trim() });
    };

    prose.addEventListener("click", onClick);
    return () => prose.removeEventListener("click", onClick);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!target || !dialog) return;
    const previousFocus = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previousFocus instanceof HTMLElement) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [target]);

  if (!target) return null;

  return (
    <dialog
      ref={dialogRef}
      className="lightbox"
      aria-label={target.alt || "放大查看配图"}
      onCancel={() => setTarget(null)}
      onClick={() => setTarget(null)}
    >
      <figure className="lightbox__figure" onClick={(e) => e.stopPropagation()}>
        <img
          src={target.src}
          alt={target.alt}
          className="lightbox__img"
          onClick={() => setTarget(null)}
        />
        <figcaption className="lightbox__bar">
          <span className="lightbox__caption">{target.alt || "点击任意处或按 Esc 关闭"}</span>
          <button
            type="button"
            className="lightbox__close"
            onClick={() => setTarget(null)}
            aria-label="关闭大图预览"
          >
            ESC
          </button>
        </figcaption>
      </figure>
    </dialog>
  );
}
