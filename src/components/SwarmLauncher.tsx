"use client";

import { useEffect } from "react";

const launch = () => {
  void import("@/lib/blueprintSwarm").then((mod) => mod.toggleBlueprintSwarm());
};

/**
 * 全局懒加载触发器：平时不加载重绘引擎代码，仅在快捷键 Alt+Shift+S 或自定义事件时按需拉取。
 */
export default function SwarmLauncher() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && event.shiftKey && event.code === "KeyS") {
        const active = document.activeElement;
        if (
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement ||
          active instanceof HTMLSelectElement ||
          (active instanceof HTMLElement && active.isContentEditable)
        ) {
          return;
        }
        event.preventDefault();
        launch();
      }
    };

    const onTrigger = () => launch();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("launch-blueprint-swarm", onTrigger);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("launch-blueprint-swarm", onTrigger);
    };
  }, []);

  return null;
}

export function SwarmTriggerButton({
  className,
  label = "蓝图重绘",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      className={className ?? "swarm-trigger"}
      onClick={launch}
      title="召唤多智能体光标从空白蓝图实时重绘本页 (Alt+Shift+S)"
    >
      {label}
    </button>
  );
}
