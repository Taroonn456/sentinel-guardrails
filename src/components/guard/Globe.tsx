import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { LAND_H, LAND_MASK, LAND_W } from "./land-mask";
import { cn } from "@/lib/utils";

export type GlobeTone = "danger" | "warning" | "success" | "info" | "primary";
export interface GlobeArc {
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  tone: GlobeTone;
}
export interface GlobeMarker {
  lat: number;
  lon: number;
  label?: string;
  tone: GlobeTone;
}

interface GlobeProps {
  arcs?: GlobeArc[];
  markers?: GlobeMarker[];
  /** Longitude and latitude the globe faces. Defaults to India. */
  center?: { lat: number; lon: number };
  className?: string;
  label?: string;
}

type Vec = [number, number, number];
const RAD = Math.PI / 180;

function toVec(lat: number, lon: number): Vec {
  const la = lat * RAD;
  const lo = lon * RAD;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}

function buildLandDots(): Vec[] {
  const bin = atob(LAND_MASK);
  const dots: Vec[] = [];
  for (let j = 0; j < LAND_H; j++) {
    const lat = 89 - j * 2;
    // Fewer dots near the poles keeps the spacing even.
    const step = Math.max(1, Math.round(1 / Math.max(0.12, Math.cos(lat * RAD))));
    for (let i = 0; i < LAND_W; i += step) {
      const bit = j * LAND_W + i;
      if ((bin.charCodeAt(bit >> 3) >> (7 - (bit & 7))) & 1) dots.push(toVec(lat, -179 + i * 2));
    }
  }
  return dots;
}

/** A dotted 3D globe with animated arcs, drawn on a canvas. Drag to rotate. */
export function Globe({ arcs = [], markers = [], center = { lat: 21, lon: 79 }, className, label }: GlobeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const data = useRef({ arcs, markers });
  data.current = { arcs, markers };
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const css = getComputedStyle(document.documentElement);
    const color = (name: string) => css.getPropertyValue(name).trim() || "#fff";
    const tones: Record<GlobeTone, string> = {
      danger: color("--danger"),
      warning: color("--warning"),
      success: color("--success"),
      info: color("--info"),
      primary: color("--primary"),
    };
    const dotColor = color("--foreground");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) setPaused(true);

    const dots = buildLandDots();
    let yaw = -center.lon * RAD;
    const pitch = center.lat * RAD;
    let drag: { x: number; yaw: number } | null = null;
    let offset = 0;
    let size = 0;
    let raf = 0;
    let last = performance.now();
    let clock = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = Math.max(160, Math.min(wrap.clientWidth, wrap.clientHeight));
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    resize();

    const project = (v: Vec, r: number, cy: number, sy: number, cp: number, sp: number) => {
      const x = v[0] * cy + v[2] * sy;
      const z0 = -v[0] * sy + v[2] * cy;
      const y = v[1] * cp - z0 * sp;
      const z = v[1] * sp + z0 * cp;
      return { x: size / 2 + x * r, y: size / 2 - y * r, z };
    };

    const draw = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (!pausedRef.current && !drag) {
        clock += dt;
        // Sway gently around the centre so the target region never leaves view.
        offset = Math.sin(clock / 9000) * 0.5;
      }
      const r = size * 0.42;
      const y0 = yaw - offset;
      const cy = Math.cos(y0);
      const sy = Math.sin(y0);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      ctx.clearRect(0, 0, size, size);

      const halo = ctx.createRadialGradient(size / 2, size / 2, r * 0.82, size / 2, size / 2, r * 1.2);
      halo.addColorStop(0, "transparent");
      halo.addColorStop(0.45, tones.info);
      halo.addColorStop(1, "transparent");
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, size, size);

      const body = ctx.createRadialGradient(size * 0.4, size * 0.36, r * 0.1, size / 2, size / 2, r);
      body.addColorStop(0, tones.info);
      body.addColorStop(1, "transparent");
      ctx.globalAlpha = 0.1;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.fillStyle = body;
      ctx.fill();
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = tones.info;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = dotColor;
      const dotSize = Math.max(0.7, size / 520);
      for (const d of dots) {
        const p = project(d, r, cy, sy, cp, sp);
        if (p.z <= 0) continue;
        ctx.globalAlpha = 0.16 + p.z * 0.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, dotSize * (0.6 + p.z * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      const { arcs: liveArcs, markers: liveMarkers } = data.current;
      liveArcs.forEach((arc, index) => {
        const a = toVec(arc.from.lat, arc.from.lon);
        const b = toVec(arc.to.lat, arc.to.lon);
        const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
        const angle = Math.acos(dot);
        if (angle < 0.01) return;
        const lift = 0.12 + angle * 0.16;
        const steps = 48;
        const head = pausedRef.current ? 1 : ((clock / 2200 + index * 0.37) % 1.25) / 1;
        ctx.strokeStyle = tones[arc.tone];
        ctx.lineWidth = 1.4;
        let prev: { x: number; y: number; z: number } | null = null;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const k1 = Math.sin((1 - t) * angle) / Math.sin(angle);
          const k2 = Math.sin(t * angle) / Math.sin(angle);
          const h = 1 + lift * Math.sin(Math.PI * t);
          const v: Vec = [(a[0] * k1 + b[0] * k2) * h, (a[1] * k1 + b[1] * k2) * h, (a[2] * k1 + b[2] * k2) * h];
          const p = project(v, r, cy, sy, cp, sp);
          const visible = p.z > -0.05;
          if (prev && visible && t <= head) {
            const tail = Math.max(0, 1 - (head - t) * 1.6);
            ctx.globalAlpha = 0.15 + tail * 0.8;
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }
          prev = visible ? p : null;
        }
      });

      ctx.font = `500 ${Math.max(10, size / 46)}px "JetBrains Mono", monospace`;
      for (const m of liveMarkers) {
        const p = project(toVec(m.lat, m.lon), r, cy, sy, cp, sp);
        if (p.z <= 0.05) continue;
        const pulse = pausedRef.current ? 0.5 : (((clock / 1600 + m.lat) % 1) + 1) % 1;
        ctx.strokeStyle = tones[m.tone];
        ctx.fillStyle = tones[m.tone];
        ctx.globalAlpha = (1 - pulse) * 0.7;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3 + pulse * 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
        if (m.label) {
          ctx.globalAlpha = 0.9;
          ctx.fillStyle = dotColor;
          ctx.fillText(m.label, p.x + 9, p.y - 7);
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, yaw };
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (drag) yaw = drag.yaw - ((e.clientX - drag.x) / Math.max(1, size)) * 3;
    };
    const up = () => {
      drag = null;
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
    };
  }, [center.lat, center.lon]);

  return (
    <div ref={wrapRef} className={cn("relative flex aspect-square w-full items-center justify-center", className)}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label ?? "Dotted globe centred on India showing traffic arcs"}
        className="cursor-grab touch-pan-y active:cursor-grabbing"
      />
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? "Play globe animation" : "Pause globe animation"}
        className="glass absolute bottom-2 right-2 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
      >
        {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
      </button>
    </div>
  );
}
