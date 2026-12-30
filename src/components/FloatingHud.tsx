import { Mic, MicOff, Settings } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { HUD_STATE_LABELS, HudSize, HudState, JarvisSettings } from "../types";

interface FloatingHudProps {
  hudState: HudState;
  audioLevel: number;
  settings: JarvisSettings;
  onToggleMic: () => void;
  onOpenSettings: () => void;
  onPositionChange: (x: number, y: number) => void;
  onDoubleClick?: () => void;
}

const SIZE_MAP: Record<HudSize, { width: number; height: number; barMax: number; text: string }> = {
  compact: { width: 274, height: 50, barMax: 22, text: "text-[12px]" },
  default: { width: 326, height: 58, barMax: 28, text: "text-[13px]" },
  large: { width: 382, height: 66, barMax: 34, text: "text-[14px]" },
};

// Reference palette matching the user's attached Dynamic Island capsule image
const BAR_GRADIENTS = [
  "from-teal-300 to-cyan-300",
  "from-cyan-300 to-sky-300",
  "from-sky-300 to-indigo-300",
  "from-violet-300 to-fuchsia-300",
  "from-pink-300 to-rose-400",
];

export const FloatingHud: React.FC<FloatingHudProps> = ({
  hudState,
  audioLevel,
  settings,
  onToggleMic,
  onOpenSettings,
  onPositionChange,
  onDoubleClick,
}) => {
  const hudRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const dims = SIZE_MAP[settings.hudSize] || SIZE_MAP.default;
  const meta = HUD_STATE_LABELS[hudState];

  const getInitialPos = () => {
    const w = typeof window !== "undefined" ? window.innerWidth : 1280;
    const h = typeof window !== "undefined" ? window.innerHeight : 720;
    const x =
      typeof settings.hudX === "number"
        ? settings.hudX
        : Math.round((w - dims.width) / 2);
    const y =
      typeof settings.hudY === "number"
        ? settings.hudY
        : Math.max(88, Math.round(h * 0.27));
    return {
      x: Math.max(8, Math.min(x, w - dims.width - 8)),
      y: Math.max(8, Math.min(y, h - dims.height - 8)),
    };
  };

  const [pos, setPos] = useState(getInitialPos);
  const [dragging, setDragging] = useState(false);

  // Sync position when preset buttons change settings.hudX / hudY
  useEffect(() => {
    if (typeof settings.hudX === "number" && typeof settings.hudY === "number") {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setPos({
        x: Math.max(8, Math.min(settings.hudX, w - dims.width - 8)),
        y: Math.max(8, Math.min(settings.hudY, h - dims.height - 8)),
      });
    }
  }, [settings.hudX, settings.hudY, dims.width, dims.height]);

  // Keep inside viewport on window resize
  useEffect(() => {
    const handleResize = () => {
      setPos((prev) => ({
        x: Math.max(8, Math.min(prev.x, window.innerWidth - dims.width - 8)),
        y: Math.max(8, Math.min(prev.y, window.innerHeight - dims.height - 8)),
      }));
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [dims.width, dims.height]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      moved: false,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || !d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) d.moved = true;
    const nx = Math.max(8, Math.min(d.origX + dx, window.innerWidth - dims.width - 8));
    const ny = Math.max(8, Math.min(d.origY + dy, window.innerHeight - dims.height - 8));
    setPos({ x: nx, y: ny });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(d.pointerId);
    } catch {
      // ignore
    }
    if (d.moved) {
      onPositionChange(pos.x, pos.y);
    }
  };

  const labelText =
    settings.hudLabelLang === "bn"
      ? meta.bn
      : settings.hudLabelLang === "both"
      ? `${meta.en} · ${meta.bn}`
      : meta.en;

  const isOff = hudState === "VOICE_OFF";
  const isError = hudState === "ERROR";
  const isActiveWave =
    hudState === "SPEAKING" || hudState === "LISTENING" || hudState === "PROCESSING";

  const barMultipliers = [0.68, 0.85, 1.0, 0.62, 0.9];

  return (
    <div
      ref={hudRef}
      role="region"
      aria-label="JARVIS floating voice HUD"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        onDoubleClick?.();
      }}
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        width: `${dims.width}px`,
        height: `${dims.height}px`,
        opacity: Math.max(0.45, Math.min(1, settings.hudOpacity / 100)),
      }}
      className={`fixed top-0 left-0 z-40 select-none rounded-full flex items-center gap-3 pl-4 pr-2.5 overflow-hidden touch-none
        bg-gradient-to-b from-[#1a1d28] to-[#0f1118]
        border border-slate-500/25
        shadow-[0_18px_48px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.08)]
        ${dragging ? "cursor-grabbing ring-1 ring-teal-300/35" : "cursor-grab"}
        transition-shadow duration-150`}
    >
      {/* Top rainbow/cyan-to-pink shimmer accent line (inspired by attached reference image) */}
      <div className="pointer-events-none absolute top-0 left-4 right-4 h-[2px] overflow-hidden rounded-full">
        <div
          className={`h-full w-1/2 rounded-full ${
            isOff
              ? "bg-slate-600/40"
              : isError
              ? "bg-rose-400/80"
              : "bg-gradient-to-r from-teal-300/30 via-sky-300 to-pink-400"
          } ${isActiveWave ? "hud-top-shimmer" : "opacity-80"}`}
        />
      </div>

      {/* 5-bar Dynamic Island equalizer */}
      <div
        className="flex items-center justify-center gap-[4px] shrink-0"
        style={{ height: `${dims.barMax}px`, width: "42px" }}
        aria-hidden="true"
      >
        {BAR_GRADIENTS.map((grad, idx) => {
          const baseHeight = dims.barMax * barMultipliers[idx];
          const liveScale =
            hudState === "LISTENING" && audioLevel > 0.04
              ? Math.min(1, 0.3 + audioLevel * 1.45 * barMultipliers[idx])
              : hudState === "SPEAKING"
              ? Math.min(1, 0.45 + audioLevel * 0.7)
              : isOff
              ? 0.24
              : isError
              ? 0.52
              : 0.48;

          const animClass =
            hudState === "SPEAKING"
              ? "hud-bar-speaking"
              : hudState === "LISTENING" && audioLevel <= 0.04
              ? "hud-bar-idle"
              : hudState === "PROCESSING"
              ? "hud-bar-processing"
              : "";

          return (
            <span
              key={idx}
              style={{
                height: `${baseHeight}px`,
                transform: `scaleY(${liveScale})`,
                animationDelay: `${idx * 0.11}s`,
              }}
              className={`w-[4px] rounded-full transition-transform duration-100 ${
                isOff
                  ? "bg-slate-600"
                  : isError
                  ? "bg-rose-400"
                  : `bg-gradient-to-b ${grad}`
              } ${animClass}`}
            />
          );
        })}
      </div>

      {/* Minimal status label (English / Bengali / Both) */}
      <div className="min-w-0 flex-1 overflow-hidden">
        <span
          style={{ color: meta.color }}
          className={`block truncate font-semibold tracking-wider leading-none ${
            settings.hudLabelLang === "bn" ? "font-bn tracking-normal" : ""
          } ${dims.text}`}
        >
          {labelText}
        </span>
      </div>

      {/* Microphone Toggle Button */}
      <button
        type="button"
        onClick={onToggleMic}
        aria-pressed={!isOff}
        aria-label={isOff ? "Turn microphone on" : "Turn microphone off"}
        title={isOff ? "VOICE OFF — Click to listen" : "VOICE ON — Click to mute"}
        className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300/70
          ${
            isOff
              ? "bg-rose-500/15 text-rose-300 border border-rose-400/35 hover:bg-rose-500/25"
              : hudState === "LISTENING"
              ? "bg-teal-400/20 text-teal-200 border border-teal-300/60 shadow-[0_0_16px_rgba(79,230,198,0.28)]"
              : "bg-white/[0.06] text-teal-300 border border-teal-300/30 hover:bg-white/[0.12]"
          }`}
      >
        {isOff ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </button>

      {/* Circular Settings Gear Button (matches reference image) */}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Open JARVIS settings"
        title="Settings (সেটিংস)"
        className="h-9 w-9 rounded-full flex items-center justify-center shrink-0 bg-white/[0.05] border border-slate-400/20 text-sky-200 hover:bg-white/[0.12] hover:text-white hover:border-slate-300/40 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70"
      >
        <Settings className="w-4 h-4" />
      </button>
    </div>
  );
};
