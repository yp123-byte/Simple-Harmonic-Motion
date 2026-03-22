import { useEffect, useRef, useState } from "react";

interface Params {
  lengthM: number;
  angleDeg: number;
  damping: number;
  gravity: number;
}

interface PendulumState {
  theta: number;
  omega: number;
}

function rkStep(s: PendulumState, dt: number, g: number, L: number, gamma: number): PendulumState {
  function deriv(th: number, om: number) {
    return { dth: om, dom: -(g / L) * Math.sin(th) - gamma * om };
  }
  const k1 = deriv(s.theta, s.omega);
  const k2 = deriv(s.theta + k1.dth * dt / 2, s.omega + k1.dom * dt / 2);
  const k3 = deriv(s.theta + k2.dth * dt / 2, s.omega + k2.dom * dt / 2);
  const k4 = deriv(s.theta + k3.dth * dt, s.omega + k3.dom * dt);
  return {
    theta: s.theta + (dt / 6) * (k1.dth + 2 * k2.dth + 2 * k3.dth + k4.dth),
    omega: s.omega + (dt / 6) * (k1.dom + 2 * k2.dom + 2 * k3.dom + k4.dom),
  };
}

function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

export default function Pendulum() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef(0);
  const runningRef = useRef(true);
  const paramsRef = useRef<Params>({ lengthM: 1.2, angleDeg: 30, damping: 0, gravity: 9.81 });

  const pendulumState = useRef<PendulumState>({ theta: 30 * Math.PI / 180, omega: 0 });
  const lastTsRef = useRef<number | null>(null);
  const pausedTsRef = useRef<number | null>(null);

  // History ring buffer for graph
  const historyRef = useRef<Array<{ theta: number; simT: number }>>([]);
  const simTimeRef = useRef(0);
  const releaseRef = useRef({ theta: 30 * Math.PI / 180, t: 0 }); // for small-angle overlay

  // Drag state
  const draggingRef = useRef(false);
  const bobScreenRef = useRef({ x: 0, y: 0, r: 18 });
  const pivotScreenRef = useRef({ x: 0, y: 0 });
  const showApproxRef = useRef(false);

  const [isRunning, setIsRunning] = useState(true);
  const [isOpen, setIsOpen] = useState(true);
  const [showApprox, setShowApprox] = useState(false);
  const [params, setParams] = useState<Params>({ lengthM: 1.2, angleDeg: 30, damping: 0, gravity: 9.81 });
  const [cursor, setCursor] = useState<"default" | "grab" | "grabbing">("default");
  paramsRef.current = params;

  function resetPendulum(angleDeg: number) {
    const theta = angleDeg * Math.PI / 180;
    pendulumState.current = { theta, omega: 0 };
    lastTsRef.current = null;
    historyRef.current = [];
    simTimeRef.current = 0;
    releaseRef.current = { theta, t: 0 };
  }

  useEffect(() => {
    resetPendulum(params.angleDeg);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    let resizeRaf = 0;
    function resize() {
      const r = canvas.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      canvas.width = r.width * dpr; canvas.height = r.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    const ro = new ResizeObserver(() => { cancelAnimationFrame(resizeRaf); resizeRaf = requestAnimationFrame(resize); });
    ro.observe(canvas);

    function frame(ts: number) {
      try {
        const W = canvas.width / dpr, H = canvas.height / dpr;
        if (W < 10 || H < 10) { rafRef.current = requestAnimationFrame(frame); return; }

        const { gravity: g, lengthM: L, damping: gamma } = paramsRef.current;

        // Advance physics
        if (runningRef.current && !draggingRef.current) {
          if (lastTsRef.current !== null) {
            let dt = (ts - lastTsRef.current) / 1000;
            if (dt > 0.05) dt = 0.05; // cap to prevent explosion after tab switch
            // Sub-step for accuracy
            const steps = 4;
            const subDt = dt / steps;
            for (let i = 0; i < steps; i++) {
              pendulumState.current = rkStep(pendulumState.current, subDt, g, L, gamma);
            }
            simTimeRef.current += dt;
          }
          lastTsRef.current = ts;

          // Record history (approx 60fps → store every frame)
          const hist = historyRef.current;
          hist.push({ theta: pendulumState.current.theta, simT: simTimeRef.current });
          // Prune to last 10 seconds at ~60fps = 600 points
          if (hist.length > 700) hist.splice(0, hist.length - 700);
        } else if (!runningRef.current) {
          lastTsRef.current = null;
        }

        const simH = H * 0.60, graphH = H - simH;
        ctx.clearRect(0, 0, W, H);
        drawSim(ctx, W, simH, pendulumState.current, paramsRef.current);
        drawGraph(ctx, W, simH, graphH, historyRef.current, simTimeRef.current, paramsRef.current, showApproxRef.current, releaseRef.current);
      } catch (e) { console.warn(e); }
      rafRef.current = requestAnimationFrame(frame);
    }
    rafRef.current = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(rafRef.current); cancelAnimationFrame(resizeRaf); ro.disconnect(); };
  }, []);

  // Drag interaction
  useEffect(() => {
    const canvas = canvasRef.current!;
    function screenPt(cx: number, cy: number) {
      const r = canvas.getBoundingClientRect();
      return { x: cx - r.left, y: cy - r.top };
    }
    function hitBob(cx: number, cy: number) {
      const { x, y } = screenPt(cx, cy);
      const { x: bx, y: by, r } = bobScreenRef.current;
      return Math.hypot(x - bx, y - by) <= r + 8;
    }
    function angleFromPivot(cx: number, cy: number) {
      const { x, y } = screenPt(cx, cy);
      const { x: px, y: py } = pivotScreenRef.current;
      return Math.atan2(x - px, y - py); // atan2(dx, dy) gives angle from vertical
    }

    function onMD(e: MouseEvent) {
      if (!hitBob(e.clientX, e.clientY)) return;
      e.preventDefault();
      draggingRef.current = true; setCursor("grabbing");
    }
    function onMM(e: MouseEvent) {
      if (draggingRef.current) {
        const angle = clamp(angleFromPivot(e.clientX, e.clientY), -Math.PI * 0.95, Math.PI * 0.95);
        pendulumState.current = { theta: angle, omega: 0 };
      } else {
        setCursor(hitBob(e.clientX, e.clientY) ? "grab" : "default");
      }
    }
    function onMU() {
      if (!draggingRef.current) return;
      draggingRef.current = false; setCursor("default");
      historyRef.current = [];
      simTimeRef.current = 0;
      releaseRef.current = { theta: pendulumState.current.theta, t: 0 };
    }
    function onTS(e: TouchEvent) {
      if (!hitBob(e.touches[0].clientX, e.touches[0].clientY)) return;
      e.preventDefault(); draggingRef.current = true; setCursor("grabbing");
    }
    function onTM(e: TouchEvent) {
      if (!draggingRef.current) return; e.preventDefault();
      const angle = clamp(angleFromPivot(e.touches[0].clientX, e.touches[0].clientY), -Math.PI * 0.95, Math.PI * 0.95);
      pendulumState.current = { theta: angle, omega: 0 };
    }
    function onTE() {
      if (!draggingRef.current) return;
      draggingRef.current = false; setCursor("default");
      historyRef.current = []; simTimeRef.current = 0;
      releaseRef.current = { theta: pendulumState.current.theta, t: 0 };
    }

    canvas.addEventListener("mousedown", onMD);
    window.addEventListener("mousemove", onMM);
    window.addEventListener("mouseup", onMU);
    canvas.addEventListener("touchstart", onTS, { passive: false });
    canvas.addEventListener("touchmove", onTM, { passive: false });
    canvas.addEventListener("touchend", onTE);
    return () => {
      canvas.removeEventListener("mousedown", onMD);
      window.removeEventListener("mousemove", onMM);
      window.removeEventListener("mouseup", onMU);
      canvas.removeEventListener("touchstart", onTS);
      canvas.removeEventListener("touchmove", onTM);
      canvas.removeEventListener("touchend", onTE);
    };
  }, []);

  function drawArrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, lbl: string) {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    if (len < 3) return;
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    const hl = Math.min(9, len * 0.35);
    const angle = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(angle - 0.4), y2 - hl * Math.sin(angle - 0.4));
    ctx.lineTo(x2 - hl * Math.cos(angle + 0.4), y2 - hl * Math.sin(angle + 0.4));
    ctx.closePath(); ctx.fill();
    ctx.font = "bold 10px 'Inter',sans-serif";
    const nx = (x2 + x1) / 2, ny = (y2 + y1) / 2;
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(lbl, nx + 6, ny - 6);
    ctx.restore();
  }

  function drawSim(ctx: CanvasRenderingContext2D, W: number, H: number, state: PendulumState, p: Params) {
    const { theta, omega } = state;
    const g = p.gravity, L = p.lengthM, gamma = p.damping;

    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);

    // Pivot
    const pivX = W / 2, pivY = H * 0.12;
    pivotScreenRef.current = { x: pivX, y: pivY };

    // Scale: 1 meter = adaptive pixels
    const maxLpx = Math.min(H * 0.78, W * 0.38);
    const scale = maxLpx / Math.max(p.lengthM, 0.1); // px per meter (capped)
    const Lpx = clamp(L * scale, 40, maxLpx);
    const bobR = 18;
    const bobX = pivX + Lpx * Math.sin(theta);
    const bobY = pivY + Lpx * Math.cos(theta);
    bobScreenRef.current = { x: bobX, y: bobY, r: bobR };

    // Ceiling mount
    ctx.save();
    ctx.fillStyle = "#374151";
    ctx.fillRect(pivX - 28, pivY - 14, 56, 14);
    ctx.strokeStyle = "#374151"; ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(pivX - 28 + i * 14, pivY - 14); ctx.lineTo(pivX - 28 + i * 14 - 5, pivY - 22); ctx.stroke();
    }
    ctx.restore();

    // Angle arc indicator
    if (Math.abs(theta) > 0.05) {
      ctx.save(); ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(pivX, pivY, 36, Math.PI / 2 - 0.01, Math.PI / 2 + theta, theta < 0);
      ctx.stroke();
      ctx.fillStyle = "#9ca3af"; ctx.font = "9px 'Inter',sans-serif"; ctx.textAlign = "center";
      const midA = Math.PI / 2 + theta / 2;
      ctx.fillText(`${(theta * 180 / Math.PI).toFixed(1)}°`, pivX + 46 * Math.cos(midA), pivY + 46 * Math.sin(midA));
      ctx.restore();
    }

    // Vertical dashed guide
    ctx.save(); ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 1; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.moveTo(pivX, pivY); ctx.lineTo(pivX, pivY + Lpx + 10); ctx.stroke();
    ctx.setLineDash([]); ctx.restore();

    // Rod
    ctx.save(); ctx.strokeStyle = "#374151"; ctx.lineWidth = 2.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(pivX, pivY); ctx.lineTo(bobX, bobY); ctx.stroke(); ctx.restore();

    // Pivot pin
    ctx.save(); ctx.fillStyle = "#374151"; ctx.beginPath(); ctx.arc(pivX, pivY, 5, 0, Math.PI * 2); ctx.fill(); ctx.restore();

    // Drag ring
    if (draggingRef.current) { ctx.save(); ctx.strokeStyle = "#7f1d1d"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(bobX, bobY, bobR + 5, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }

    // Bob
    ctx.save();
    ctx.beginPath(); ctx.arc(bobX, bobY, bobR, 0, Math.PI * 2);
    ctx.fillStyle = "#dc2626"; ctx.fill(); ctx.strokeStyle = "#991b1b"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.beginPath(); ctx.ellipse(bobX - 5, bobY - 6, 6, 4, -Math.PI / 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Velocity vector (tangential, perpendicular to rod)
    const vMag = omega * Lpx; // tangential velocity in px/s
    const maxV = Math.abs(releaseRef.current.theta) * Math.sqrt(g / L) * Lpx;
    const vLen = maxV > 1 ? clamp((vMag / maxV) * 70, -90, 90) : 0;
    if (Math.abs(vLen) > 2) {
      const perpX = Math.cos(theta), perpY = -Math.sin(theta); // tangential direction
      drawArrow(ctx, bobX, bobY, bobX + perpX * vLen, bobY + perpY * vLen, "#16a34a", "v");
    }

    // Acceleration vector (toward centripetal + tangential)
    // Centripetal: toward pivot, magnitude = ω²·L
    // Tangential: along rod perp, magnitude = α·L = -(g/L·sin(θ) + γ·ω)·L
    const centrip = omega * omega * Lpx; // px/s²
    const tang = -(g / L) * Math.sin(theta) * Lpx - gamma * omega * Lpx;
    const maxA = (g / Math.max(L, 0.1)) * Lpx;
    const cScale = maxA > 1 ? clamp((centrip / maxA) * 60, 0, 80) : 0;
    const tScale = maxA > 1 ? clamp((tang / maxA) * 60, -80, 80) : 0;
    // Centripetal direction: from bob toward pivot
    const cpX = (pivX - bobX) / Lpx, cpY = (pivY - bobY) / Lpx;
    // Tangential direction: perpendicular to rod
    const tpX = Math.cos(theta), tpY = -Math.sin(theta);
    const aEndX = bobX + cpX * cScale + tpX * tScale;
    const aEndY = bobY + cpY * cScale + tpY * tScale;
    if (Math.hypot(aEndX - bobX, aEndY - bobY) > 3) {
      drawArrow(ctx, bobX, bobY, aEndX, aEndY, "#dc2626", "a");
    }

    // Drag hint
    if (!draggingRef.current) {
      ctx.save(); ctx.fillStyle = "rgba(107,114,128,0.5)"; ctx.font = "10px 'Inter',sans-serif";
      ctx.textAlign = "center"; ctx.fillText("drag bob to reposition", bobX, bobY + bobR + 14); ctx.restore();
    }

    // KE / PE energy bar
    const KE = 0.5 * L * L * omega * omega;
    const PE = g * L * (1 - Math.cos(theta));
    const E0 = g * L * (1 - Math.cos(releaseRef.current.theta));
    const totalE = Math.max(KE + PE, 0.001);
    const barW = 100, barH = 8, barX = W - barW - 12, barY = H - 28;
    ctx.save();
    ctx.fillStyle = "#f3f4f6"; ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = "#16a34a"; ctx.fillRect(barX, barY, barW * clamp(KE / Math.max(E0, 0.001), 0, 1), barH);
    ctx.fillStyle = "#2563eb"; ctx.fillRect(barX + barW * clamp(KE / Math.max(E0, 0.001), 0, 1), barY, barW * clamp(PE / Math.max(E0, 0.001), 0, 1), barH);
    ctx.strokeStyle = "#d1d5db"; ctx.lineWidth = 1; ctx.strokeRect(barX, barY, barW, barH);
    ctx.fillStyle = "#6b7280"; ctx.font = "9px 'Inter',sans-serif"; ctx.textAlign = "right";
    ctx.fillText("KE", barX - 4, barY + barH - 1);
    ctx.fillStyle = "#9ca3af"; ctx.textAlign = "left";
    ctx.fillText(`E  (${(totalE / Math.max(E0, 0.001) * 100).toFixed(0)}%)`, barX + barW + 4, barY + barH - 1);
    ctx.restore();
  }

  function drawGraph(
    ctx: CanvasRenderingContext2D, W: number, oY: number, H: number,
    history: Array<{ theta: number; simT: number }>,
    simT: number, p: Params, showApprox: boolean,
    relState: { theta: number; t: number }
  ) {
    const pL = 50, pR = 18, pT = 18, pB = 28;
    const gW = W - pL - pR, gH = H - pT - pB, gX = pL, gY = oY + pT;
    ctx.fillStyle = "#f9fafb"; ctx.fillRect(0, oY, W, H);
    ctx.save(); ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = gY + (i / 4) * gH; ctx.beginPath(); ctx.moveTo(gX, y); ctx.lineTo(gX + gW, y); ctx.stroke(); }
    for (let i = 0; i <= 8; i++) { const x = gX + (i / 8) * gW; ctx.beginPath(); ctx.moveTo(x, gY); ctx.lineTo(x, gY + gH); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.strokeStyle = "#374151"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(gX, gY); ctx.lineTo(gX, gY + gH); ctx.lineTo(gX + gW, gY + gH); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 1; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.moveTo(gX, gY + gH / 2); ctx.lineTo(gX + gW, gY + gH / 2); ctx.stroke();
    ctx.setLineDash([]); ctx.restore();

    const tw = 8; // time window in seconds
    const startT = simT - tw;
    const dispAmp = Math.max(Math.abs(relState.theta), 0.05, 0.01);

    // Small-angle approximation overlay
    if (showApprox) {
      const w0 = Math.sqrt(p.gravity / Math.max(p.lengthM, 0.01));
      ctx.save(); ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]);
      ctx.beginPath(); let down = false;
      for (let i = 0; i <= 400; i++) {
        const t = startT + (i / 400) * tw;
        if (t < 0) continue;
        const dt = t - relState.t;
        const px = relState.theta * Math.cos(w0 * Math.max(dt, 0)) * Math.exp(-p.damping * Math.max(dt, 0));
        const nx = gX + (i / 400) * gW;
        const ny = gY + gH / 2 - (px / dispAmp) * (gH / 2 - 4);
        if (!down) { ctx.moveTo(nx, ny); down = true; } else ctx.lineTo(nx, ny);
      }
      ctx.stroke(); ctx.setLineDash([]); ctx.restore();
    }

    // Actual trajectory from history
    if (history.length > 1) {
      ctx.save(); ctx.strokeStyle = "#111827"; ctx.lineWidth = 2; ctx.beginPath();
      let down = false;
      for (let i = 0; i < history.length; i++) {
        const { theta, simT: t } = history[i];
        if (t < startT) continue;
        const nx = gX + ((t - startT) / tw) * gW;
        const ny = gY + gH / 2 - (theta / dispAmp) * (gH / 2 - 4);
        if (!isFinite(ny)) continue;
        if (!down) { ctx.moveTo(nx, ny); down = true; } else ctx.lineTo(nx, ny);
      }
      ctx.stroke(); ctx.restore();
    }

    // Current dot
    if (history.length > 0) {
      const last = history[history.length - 1];
      const dotY = gY + gH / 2 - (last.theta / dispAmp) * (gH / 2 - 4);
      if (isFinite(dotY)) {
        ctx.save(); ctx.fillStyle = "#dc2626"; ctx.beginPath();
        ctx.arc(gX + gW, dotY, 5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    }

    // Axis labels
    const maxDeg = (dispAmp * 180 / Math.PI).toFixed(1);
    ctx.save(); ctx.fillStyle = "#374151"; ctx.font = "11px 'Inter',sans-serif"; ctx.textAlign = "right";
    ctx.fillText(`+${maxDeg}°`, gX - 4, gY + 9);
    ctx.fillText("0°", gX - 4, gY + gH / 2 + 4);
    ctx.fillText(`-${maxDeg}°`, gX - 4, gY + gH - 2);
    ctx.textAlign = "center"; ctx.fillStyle = "#6b7280";
    ctx.fillText("θ(t) — pendulum angle", gX + gW / 2, oY + H - 4);
    ctx.fillStyle = "#9ca3af"; ctx.font = "10px 'Inter',sans-serif";
    for (let i = 0; i <= 4; i++) {
      const t = startT + (i / 4) * tw; if (t < 0) continue;
      ctx.fillText(`${t.toFixed(1)}s`, gX + (i / 4) * gW, gY + gH + 16);
    }
    if (showApprox) {
      ctx.fillStyle = "#9ca3af"; ctx.textAlign = "left"; ctx.font = "9px 'Inter',sans-serif";
      ctx.setLineDash([4, 4]); ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(gX + 4, gY + 6); ctx.lineTo(gX + 18, gY + 6); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillText("Small-angle approx.", gX + 22, gY + 10);
    }
    ctx.restore();
  }

  function togglePlay() {
    if (runningRef.current) {
      runningRef.current = false; setIsRunning(false); lastTsRef.current = null;
    } else { runningRef.current = true; setIsRunning(true); }
  }

  function handleAngleChange(deg: number) {
    setParams(p => ({ ...p, angleDeg: deg }));
    resetPendulum(deg);
  }

  // Derived values
  const w0 = Math.sqrt(params.gravity / Math.max(params.lengthM, 0.01));
  const T_small = 2 * Math.PI / w0;
  const theta0 = params.angleDeg * Math.PI / 180;
  const T_approx = T_small * (1 + theta0 ** 2 / 16 + 11 * theta0 ** 4 / 3072); // Legendre series
  const isLargeAngle = params.angleDeg > 20;

  return (
    <div className="h-full flex flex-col bg-white text-gray-900">
      <div className="border-b border-gray-200 px-4 py-2 flex items-center justify-end gap-2 shrink-0">
        <button
          onClick={() => { showApproxRef.current = !showApproxRef.current; setShowApprox(v => !v); }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${showApprox ? "bg-white border-gray-300 text-gray-700 hover:bg-gray-50" : "bg-gray-100 border-gray-200 text-gray-400"}`}
        >
          <svg width="12" height="12" viewBox="0 0 12 12"><path d="M1 6 C2 3 4 3 6 6 S10 9 11 6" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/></svg>
          Small-angle approx.
        </button>
        <button
          onClick={() => resetPendulum(params.angleDeg)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors"
        >
          ↺ Reset
        </button>
        <button onClick={togglePlay}
          className={`flex items-center gap-2 px-4 py-1.5 rounded-lg font-medium text-sm border transition-colors ${isRunning ? "bg-white text-gray-900 border-gray-300 hover:bg-gray-50" : "bg-gray-900 text-white border-gray-900 hover:bg-gray-700"}`}>
          {isRunning
            ? <><svg width="10" height="10" viewBox="0 0 14 14" fill="currentColor"><rect x="2" y="1" width="4" height="12" rx="1"/><rect x="8" y="1" width="4" height="12" rx="1"/></svg>Pause</>
            : <><svg width="10" height="10" viewBox="0 0 14 14" fill="currentColor"><polygon points="2,1 13,7 2,13"/></svg>Resume</>}
        </button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <main className="flex-1 p-3 min-w-0 overflow-hidden">
          <div className="h-full rounded-xl border border-gray-200 overflow-hidden">
            <canvas ref={canvasRef} className="w-full h-full block" style={{ cursor }}/>
          </div>
        </main>

        <aside style={{ width: isOpen ? 272 : 40 }} className="flex flex-col border-l border-gray-200 bg-gray-50 transition-all duration-200 shrink-0">
          <button onClick={() => setIsOpen(o => !o)} className="h-10 flex items-center justify-center border-b border-gray-200 text-gray-500 hover:bg-gray-100 transition-colors shrink-0">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className={`transition-transform duration-200 ${isOpen ? "" : "rotate-180"}`}>
              <path d="M10 4L6 8L10 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>

          {isOpen && (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <section>
                <h2 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Parameters</h2>
                <div className="space-y-4">
                  <Slider label="Length (L)" value={params.lengthM} min={0.2} max={4} step={0.05} display={`${params.lengthM.toFixed(2)} m`}
                    onChange={v => { setParams(p => ({ ...p, lengthM: v })); resetPendulum(params.angleDeg); }}/>
                  <Slider label="Initial angle (θ₀)" value={params.angleDeg} min={2} max={170} step={1} display={`${params.angleDeg}°`}
                    onChange={handleAngleChange}/>
                  <Slider label="Damping (γ)" value={params.damping} min={0} max={2} step={0.01} display={params.damping.toFixed(2)}
                    onChange={v => setParams(p => ({ ...p, damping: v }))}/>
                  <Slider label="Gravity (g)" value={params.gravity} min={0.5} max={25} step={0.1} display={`${params.gravity.toFixed(1)} m/s²`}
                    onChange={v => { setParams(p => ({ ...p, gravity: v })); resetPendulum(params.angleDeg); }}/>
                </div>
              </section>

              <section className="border-t border-gray-200 pt-4">
                <h2 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Derived</h2>
                <div className="space-y-2">
                  {[
                    ["ω₀ (small angle)", `${w0.toFixed(3)} rad/s`],
                    ["T (small angle)", `${T_small.toFixed(3)} s`],
                    ["T (Legendre)", `${T_approx.toFixed(3)} s`],
                    ["Equation", "θ̈ + (g/L)sinθ = 0"],
                  ].map(([l, v]) => (
                    <div key={l} className="flex justify-between gap-2">
                      <span className="text-xs text-gray-500">{l}</span>
                      <span className="text-xs font-mono text-gray-900 text-right shrink-0">{v}</span>
                    </div>
                  ))}
                </div>
                {isLargeAngle && (
                  <div className="mt-2 px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] text-amber-700">
                    Large angle — nonlinear physics is active. Period is longer than small-angle prediction.
                  </div>
                )}
              </section>

              <section className="border-t border-gray-200 pt-4">
                <h2 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Energy bar</h2>
                <div className="space-y-1 text-[10px] text-gray-500">
                  <div className="flex items-center gap-2"><div className="w-5 h-2 bg-green-600 rounded-sm"/><span>Kinetic energy (KE)</span></div>
                  <div className="flex items-center gap-2"><div className="w-5 h-2 bg-blue-600 rounded-sm"/><span>Potential energy (PE)</span></div>
                  <p className="leading-relaxed mt-1">Without damping, total energy (KE+PE) is conserved. The percentage shown is the fraction of the original energy remaining.</p>
                </div>
              </section>

              <section className="border-t border-gray-200 pt-4">
                <h2 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Physics</h2>
                <p className="text-[10px] text-gray-400 leading-relaxed">
                  Uses RK4 numerical integration of the exact nonlinear equation. Unlike SHO, the period depends on amplitude — a hallmark of nonlinear dynamics. Toggle "Small-angle approx." to compare.
                </p>
              </section>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, display, onChange }: { label: string; value: number; min: number; max: number; step: number; display: string; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="flex justify-between mb-1"><label className="text-xs text-gray-600">{label}</label><span className="text-xs font-mono text-gray-900">{display}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className="w-full accent-gray-900"/>
      <div className="flex justify-between text-[10px] text-gray-400 mt-0.5"><span>{min}</span><span>{max}</span></div>
    </div>
  );
}
