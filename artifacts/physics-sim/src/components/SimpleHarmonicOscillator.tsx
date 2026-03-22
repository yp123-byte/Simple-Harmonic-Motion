import { useEffect, useRef, useState } from "react";

interface OscillatorParams {
  amplitude: number;
  frequency: number;
  mass: number;
  springConstant: number;
  damping: number;
}

interface ReleaseState {
  x: number;
  v: number;
  t: number;
}

function dampedPosition(x0: number, v0: number, omega0: number, zeta: number, dt: number) {
  if (dt < 0) dt = 0;
  if (zeta < 1e-6) {
    // Undamped
    const x = x0 * Math.cos(omega0 * dt) + (v0 / omega0) * Math.sin(omega0 * dt);
    const v = -x0 * omega0 * Math.sin(omega0 * dt) + v0 * Math.cos(omega0 * dt);
    return { x, v };
  }
  const alpha = zeta * omega0;
  if (Math.abs(zeta - 1) < 1e-4) {
    // Critically damped
    const e = Math.exp(-alpha * dt);
    const x = e * (x0 + (v0 + alpha * x0) * dt);
    const v = e * ((v0 + alpha * x0) * (1 - alpha * dt) - alpha * x0);
    return { x, v };
  }
  if (zeta < 1) {
    // Underdamped
    const wd = omega0 * Math.sqrt(1 - zeta * zeta);
    const e = Math.exp(-alpha * dt);
    const B1 = x0;
    const B2 = (v0 + alpha * x0) / wd;
    const x = e * (B1 * Math.cos(wd * dt) + B2 * Math.sin(wd * dt));
    const v = e * ((-alpha * B1 + wd * B2) * Math.cos(wd * dt) + (-wd * B1 - alpha * B2) * Math.sin(wd * dt));
    return { x, v };
  }
  // Overdamped
  const gamma = omega0 * Math.sqrt(zeta * zeta - 1);
  const r1 = -alpha + gamma;
  const r2 = -alpha - gamma;
  const denom = r1 - r2;
  const C1 = (v0 - r2 * x0) / denom;
  const C2 = (r1 * x0 - v0) / denom;
  const x = C1 * Math.exp(r1 * dt) + C2 * Math.exp(r2 * dt);
  const v = C1 * r1 * Math.exp(r1 * dt) + C2 * r2 * Math.exp(r2 * dt);
  return { x, v };
}

export default function SimpleHarmonicOscillator() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number>(0);
  const startTimeRef = useRef<number | null>(null);
  const pausedAtRef = useRef<number>(0);
  const isRunningRef = useRef<boolean>(true);
  const releaseRef = useRef<ReleaseState>({ x: 120, v: 0, t: 0 });

  const isDraggingRef = useRef<boolean>(false);
  const dragXRef = useRef<number>(0);
  const ballCenterRef = useRef<{ cx: number; cy: number; r: number }>({ cx: 0, cy: 0, r: 22 });
  const equilibriumXRef = useRef<number>(0);

  const [isRunning, setIsRunning] = useState(true);
  const [isParamsOpen, setIsParamsOpen] = useState(true);
  const [showVectors, setShowVectors] = useState(true);
  const showVectorsRef = useRef(true);

  const [params, setParams] = useState<OscillatorParams>({
    amplitude: 120,
    frequency: 0.8,
    mass: 1.0,
    springConstant: 25,
    damping: 0,
  });
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const [cursor, setCursor] = useState<"default" | "grab" | "grabbing">("default");

  function canvasPos(canvas: HTMLCanvasElement, clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function getElapsed(ts: number): number {
    if (startTimeRef.current === null) return pausedAtRef.current;
    return pausedAtRef.current + (ts - startTimeRef.current) / 1000;
  }

  // Main animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;

    // Debounce resize via rAF to prevent ResizeObserver loop errors
    let resizeRaf = 0;
    function resize() {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(resize);
    });
    observer.observe(canvas);

    function draw(ts: number) {
      if (!canvas || !ctx) return;

      try {
        if (startTimeRef.current === null && isRunningRef.current) {
          startTimeRef.current = ts;
        }

        const elapsed = getElapsed(ts);
        const W = canvas.width / dpr;
        const H = canvas.height / dpr;

        if (W < 10 || H < 10) {
          animFrameRef.current = requestAnimationFrame(draw);
          return;
        }

        const { amplitude, frequency, damping } = paramsRef.current;
        const omega0 = 2 * Math.PI * Math.max(frequency, 0.01);
        const zeta = Math.max(0, damping);
        const rel = releaseRef.current;

        let x: number;
        let v: number;
        let a: number;

        if (isDraggingRef.current) {
          x = dragXRef.current;
          v = 0;
          a = -omega0 * omega0 * x;
        } else {
          const dt = isRunningRef.current ? elapsed - rel.t : pausedAtRef.current - rel.t;
          const state = dampedPosition(rel.x, rel.v, omega0, zeta, dt);
          x = state.x;
          v = state.v;
          a = -omega0 * omega0 * x - 2 * zeta * omega0 * v;
        }

        // Guard against NaN
        if (!isFinite(x)) x = 0;
        if (!isFinite(v)) v = 0;
        if (!isFinite(a)) a = 0;

        ctx.clearRect(0, 0, W, H);
        const topSection = H * 0.62;
        const graphSection = H - topSection;

        drawOscillator(ctx, W, topSection, x, v, a, amplitude, omega0, elapsed);
        drawGraph(ctx, W, topSection, graphSection, elapsed, amplitude, omega0, zeta, rel);
      } catch (err) {
        // Silently swallow canvas draw errors to keep the loop alive
        console.warn("Draw error:", err);
      }

      animFrameRef.current = requestAnimationFrame(draw);
    }

    animFrameRef.current = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animFrameRef.current);
      cancelAnimationFrame(resizeRaf);
      observer.disconnect();
    };
  }, []);

  // Mouse / touch interactions
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    function hitTest(clientX: number, clientY: number) {
      const { x, y } = canvasPos(canvas!, clientX, clientY);
      const { cx, cy, r } = ballCenterRef.current;
      return Math.hypot(x - cx, y - cy) <= r + 6;
    }

    function startDrag(clientX: number) {
      isDraggingRef.current = true;
      setCursor("grabbing");
      const { x } = canvasPos(canvas!, clientX, 0);
      const { amplitude } = paramsRef.current;
      dragXRef.current = Math.max(-amplitude, Math.min(amplitude, x - equilibriumXRef.current));
    }

    function moveDrag(clientX: number) {
      if (!isDraggingRef.current) return;
      const { x } = canvasPos(canvas!, clientX, 0);
      const { amplitude } = paramsRef.current;
      dragXRef.current = Math.max(-amplitude, Math.min(amplitude, x - equilibriumXRef.current));
    }

    function endDrag() {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      setCursor("default");
      const now = performance.now();
      const elapsed =
        startTimeRef.current !== null
          ? pausedAtRef.current + (now - startTimeRef.current) / 1000
          : pausedAtRef.current;
      releaseRef.current = { x: dragXRef.current, v: 0, t: elapsed };
    }

    function onMouseDown(e: MouseEvent) {
      if (!hitTest(e.clientX, e.clientY)) return;
      e.preventDefault();
      startDrag(e.clientX);
    }
    function onMouseMove(e: MouseEvent) {
      if (isDraggingRef.current) {
        moveDrag(e.clientX);
      } else {
        setCursor(hitTest(e.clientX, e.clientY) ? "grab" : "default");
      }
    }
    function onMouseUp() { endDrag(); }
    function onTouchStart(e: TouchEvent) {
      if (!hitTest(e.touches[0].clientX, e.touches[0].clientY)) return;
      e.preventDefault();
      startDrag(e.touches[0].clientX);
    }
    function onTouchMove(e: TouchEvent) {
      if (!isDraggingRef.current) return;
      e.preventDefault();
      moveDrag(e.touches[0].clientX);
    }
    function onTouchEnd() { endDrag(); }

    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);
    return () => {
      canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
    };
  }, []);

  function togglePlayPause() {
    if (isRunningRef.current) {
      isRunningRef.current = false;
      setIsRunning(false);
      if (startTimeRef.current !== null) {
        pausedAtRef.current += (performance.now() - startTimeRef.current) / 1000;
      }
      startTimeRef.current = null;
    } else {
      isRunningRef.current = true;
      setIsRunning(true);
      startTimeRef.current = null;
    }
  }

  function drawArrow(
    ctx: CanvasRenderingContext2D,
    fromX: number,
    y: number,
    length: number,
    color: string,
    label: string
  ) {
    if (Math.abs(length) < 2) return;
    const dir = length > 0 ? 1 : -1;
    const absLen = Math.abs(length);
    const toX = fromX + length;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fromX, y);
    ctx.lineTo(toX, y);
    ctx.stroke();

    // Arrowhead
    const headLen = Math.min(8, absLen * 0.4);
    ctx.beginPath();
    ctx.moveTo(toX, y);
    ctx.lineTo(toX - dir * headLen, y - 5);
    ctx.lineTo(toX - dir * headLen, y + 5);
    ctx.closePath();
    ctx.fill();

    // Label
    ctx.font = "bold 10px 'Inter', sans-serif";
    ctx.textAlign = dir > 0 ? "left" : "right";
    ctx.fillText(label, toX + dir * 4, y - 6);
    ctx.restore();
  }

  function drawOscillator(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    x: number,
    v: number,
    a: number,
    amplitude: number,
    omega: number,
    _elapsed: number
  ) {
    const centerX = W / 2;
    const wallX = centerX - amplitude - 60;
    const equilibriumX = centerX;
    const massX = equilibriumX + x;
    const springY = H * 0.42;
    const massRadius = 22;

    equilibriumXRef.current = equilibriumX;
    ballCenterRef.current = { cx: massX, cy: springY, r: massRadius };

    // Background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    // Equilibrium dashed line
    ctx.save();
    ctx.strokeStyle = "#bbbbbb";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(equilibriumX, springY - 80);
    ctx.lineTo(equilibriumX, springY + 80);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Wall
    ctx.save();
    ctx.fillStyle = "#d1d5db";
    ctx.strokeStyle = "#374151";
    ctx.lineWidth = 2;
    ctx.fillRect(wallX - 24, springY - 60, 24, 120);
    ctx.strokeRect(wallX - 24, springY - 60, 24, 120);
    ctx.strokeStyle = "#9ca3af";
    ctx.lineWidth = 1;
    const brickH = 120 / 6;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(wallX - 24, springY - 60 + i * brickH);
      ctx.lineTo(wallX, springY - 60 + i * brickH);
      ctx.stroke();
    }
    ctx.restore();

    // Spring
    ctx.save();
    const springStartX = wallX;
    const springEndX = massX - massRadius;
    const springLen = springEndX - springStartX;
    const coils = 10;
    const coilSpacing = springLen / (coils * 2 + 2);
    if (coilSpacing > 0) {
      const coilAmp = Math.min(10, coilSpacing * 0.8);
      ctx.strokeStyle = "#374151";
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(springStartX, springY);
      ctx.lineTo(springStartX + coilSpacing, springY);
      for (let i = 0; i < coils; i++) {
        const x0 = springStartX + coilSpacing + i * 2 * coilSpacing;
        ctx.lineTo(x0 + coilSpacing * 0.5, springY - coilAmp);
        ctx.lineTo(x0 + coilSpacing, springY + coilAmp);
        ctx.lineTo(x0 + coilSpacing * 1.5, springY - coilAmp);
        ctx.lineTo(x0 + 2 * coilSpacing, springY);
      }
      ctx.lineTo(springEndX, springY);
      ctx.stroke();
    } else {
      // Draw compressed spring as a flat line
      ctx.strokeStyle = "#374151";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(springStartX, springY);
      ctx.lineTo(Math.max(springStartX, springEndX), springY);
      ctx.stroke();
    }
    ctx.restore();

    // Ball drag ring
    if (isDraggingRef.current) {
      ctx.save();
      ctx.strokeStyle = "#7f1d1d";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(massX, springY, massRadius + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ball
    ctx.save();
    ctx.beginPath();
    ctx.arc(massX, springY, massRadius, 0, Math.PI * 2);
    ctx.fillStyle = "#dc2626";
    ctx.fill();
    ctx.strokeStyle = "#991b1b";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Highlight
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.ellipse(massX - 6, springY - 8, 8, 5, -Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Velocity + acceleration arrows below ball
    if (showVectorsRef.current) {
      const maxOscAmp = Math.abs(releaseRef.current.x) || amplitude;
      const maxV = maxOscAmp * omega;
      const maxA = maxOscAmp * omega * omega;
      const maxArrowLen = Math.min(amplitude * 0.85, 120);

      const velRow = springY + massRadius + 22;
      const accRow = springY + massRadius + 48;

      // Velocity arrow (green)
      const velLen = maxV > 0 ? (v / maxV) * maxArrowLen : 0;
      drawArrow(ctx, massX, velRow, velLen, "#16a34a", "v");

      // Acceleration arrow (red)
      const accLen = maxA > 0 ? (a / maxA) * maxArrowLen : 0;
      drawArrow(ctx, massX, accRow, accLen, "#dc2626", "a");
    }

    // Equilibrium label
    ctx.save();
    ctx.fillStyle = "#9ca3af";
    ctx.font = "10px 'Inter', sans-serif";
    ctx.textAlign = "center";
    const labelY = showVectorsRef.current
      ? springY + massRadius + 72
      : springY + massRadius + 28;
    ctx.fillText("equilibrium", equilibriumX, labelY);
    ctx.restore();

    // Track tick marks
    const trackY = showVectorsRef.current
      ? springY + massRadius + 62
      : springY + massRadius + 18;
    ctx.save();
    ctx.strokeStyle = "#d1d5db";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(equilibriumX - amplitude, trackY);
    ctx.lineTo(equilibriumX + amplitude, trackY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#9ca3af";
    [-amplitude, 0, amplitude].forEach((pos) => {
      ctx.beginPath();
      ctx.moveTo(equilibriumX + pos, trackY - 4);
      ctx.lineTo(equilibriumX + pos, trackY + 4);
      ctx.stroke();
    });
    ctx.restore();

    // Drag hint
    if (!isDraggingRef.current) {
      ctx.save();
      ctx.fillStyle = "rgba(107,114,128,0.5)";
      ctx.font = "10px 'Inter', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("drag to reposition", massX, springY - massRadius - 10);
      ctx.restore();
    }
  }

  function drawGraph(
    ctx: CanvasRenderingContext2D,
    W: number,
    offsetY: number,
    H: number,
    elapsed: number,
    amplitude: number,
    omega: number,
    rel: ReleaseState
  ) {
    const padL = 55;
    const padR = 20;
    const padT = 20;
    const padB = 30;
    const gW = W - padL - padR;
    const gH = H - padT - padB;
    const gX = padL;
    const gY = offsetY + padT;

    ctx.fillStyle = "#f9fafb";
    ctx.fillRect(0, offsetY, W, H);

    // Grid
    ctx.save();
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gy = gY + (i / 4) * gH;
      ctx.beginPath(); ctx.moveTo(gX, gy); ctx.lineTo(gX + gW, gy); ctx.stroke();
    }
    for (let i = 0; i <= 8; i++) {
      const gx = gX + (i / 8) * gW;
      ctx.beginPath(); ctx.moveTo(gx, gY); ctx.lineTo(gx, gY + gH); ctx.stroke();
    }
    ctx.restore();

    // Axes
    ctx.save();
    ctx.strokeStyle = "#374151";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gX, gY); ctx.lineTo(gX, gY + gH); ctx.lineTo(gX + gW, gY + gH);
    ctx.stroke();
    ctx.restore();

    // Zero line
    ctx.save();
    ctx.strokeStyle = "#9ca3af";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(gX, gY + gH / 2); ctx.lineTo(gX + gW, gY + gH / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Position curve — uses current omega and release state so it always reflects param changes
    ctx.save();
    const points = 400;
    const timeWindow = 5;
    const startT = elapsed - timeWindow;
    const dispAmp = Math.max(Math.abs(rel.x), amplitude, 1);

    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 2;
    ctx.beginPath();
    let penDown = false;

    for (let i = 0; i <= points; i++) {
      const t = startT + (i / points) * timeWindow;
      if (t < 0) continue;
      const dt = t - rel.t;
      const px = dt >= 0 ? rel.x * Math.cos(omega * dt) : 0;
      const nx = gX + (i / points) * gW;
      const ny = gY + gH / 2 - (px / dispAmp) * (gH / 2 - 5);
      if (!penDown) { ctx.moveTo(nx, ny); penDown = true; }
      else ctx.lineTo(nx, ny);
    }
    ctx.stroke();
    ctx.restore();

    // Current position dot (red, same as ball)
    const curDt = elapsed - rel.t;
    const curPx = isDraggingRef.current
      ? dragXRef.current
      : rel.x * Math.cos(omega * curDt);
    const curY = gY + gH / 2 - (curPx / dispAmp) * (gH / 2 - 5);
    ctx.save();
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(gX + gW, curY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Axis labels
    ctx.save();
    ctx.fillStyle = "#374151";
    ctx.font = "11px 'Inter', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("+A", gX - 6, gY + 9);
    ctx.fillText("0", gX - 6, gY + gH / 2 + 4);
    ctx.fillText("-A", gX - 6, gY + gH - 2);

    ctx.textAlign = "center";
    ctx.fillStyle = "#6b7280";
    ctx.fillText("x(t) = A·cos(ωt)", gX + gW / 2, offsetY + H - 4);

    ctx.fillStyle = "#9ca3af";
    ctx.font = "10px 'Inter', sans-serif";
    for (let i = 0; i <= 5; i++) {
      const t = elapsed - timeWindow + (i / 5) * timeWindow;
      if (t < 0) continue;
      ctx.fillText(`${t.toFixed(1)}s`, gX + (i / 5) * gW, gY + gH + 16);
    }
    ctx.restore();
  }

  const omega = 2 * Math.PI * params.frequency;
  const period = 1 / params.frequency;
  const currentAmp = Math.abs(releaseRef.current.x);
  const energy = 0.5 * params.springConstant * currentAmp * currentAmp;

  function updateAmplitude(a: number) {
    setParams(p => ({ ...p, amplitude: a }));
    const now = performance.now();
    const elapsed =
      startTimeRef.current !== null
        ? pausedAtRef.current + (now - startTimeRef.current) / 1000
        : pausedAtRef.current;
    releaseRef.current = { x: a, t: elapsed };
  }

  return (
    <div className="min-h-screen bg-white text-gray-900 flex flex-col">
      {/* Header */}
      <header className="border-b border-gray-200 px-5 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gray-900 flex items-center justify-center shrink-0">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M1 8 C3 4, 5 4, 8 8 S13 12, 15 8" stroke="white" strokeWidth="2" strokeLinecap="round" fill="none"/>
            </svg>
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900 leading-tight">Physics Simulations</h1>
            <p className="text-xs text-gray-500">Simple Harmonic Oscillator</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Vector toggle */}
          <button
            onClick={() => {
              showVectorsRef.current = !showVectorsRef.current;
              setShowVectors(v => !v);
            }}
            title={showVectors ? "Hide velocity & acceleration vectors" : "Show velocity & acceleration vectors"}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              showVectors
                ? "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"
                : "bg-gray-100 border-gray-200 text-gray-400"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-green-600 inline-block"/>
            <span className="w-2 h-2 rounded-full bg-red-600 inline-block"/>
            {showVectors ? "Vectors on" : "Vectors off"}
          </button>

          {/* Play/Pause */}
          <button
            onClick={togglePlayPause}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-lg font-medium text-sm transition-colors border ${
              isRunning
                ? "bg-white text-gray-900 border-gray-300 hover:bg-gray-50"
                : "bg-gray-900 text-white border-gray-900 hover:bg-gray-700"
            }`}
          >
            {isRunning ? (
              <>
                <svg width="12" height="12" viewBox="0 0 14 14" fill="currentColor">
                  <rect x="2" y="1" width="4" height="12" rx="1"/>
                  <rect x="8" y="1" width="4" height="12" rx="1"/>
                </svg>
                Pause
              </>
            ) : (
              <>
                <svg width="12" height="12" viewBox="0 0 14 14" fill="currentColor">
                  <polygon points="2,1 13,7 2,13"/>
                </svg>
                Resume
              </>
            )}
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Canvas area */}
        <main className="flex-1 flex flex-col p-4 gap-0 min-w-0 overflow-hidden">
          <div
            className="relative flex-1 rounded-xl overflow-hidden border border-gray-200 bg-white"
            style={{ minHeight: 320 }}
          >
            <canvas
              ref={canvasRef}
              className="w-full h-full"
              style={{ display: "block", cursor }}
            />
          </div>
        </main>

        {/* Collapsible sidebar */}
        <div className={`flex flex-col border-l border-gray-200 bg-gray-50 transition-all duration-200 ${isParamsOpen ? "w-72" : "w-10"}`}>
          {/* Collapse toggle */}
          <button
            onClick={() => setIsParamsOpen(o => !o)}
            className="flex items-center justify-center h-10 border-b border-gray-200 text-gray-500 hover:bg-gray-100 shrink-0 transition-colors"
            title={isParamsOpen ? "Collapse panel" : "Expand panel"}
          >
            <svg
              width="16" height="16" viewBox="0 0 16 16" fill="none"
              className={`transition-transform duration-200 ${isParamsOpen ? "" : "rotate-180"}`}
            >
              <path d="M10 4L6 8L10 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>

          {isParamsOpen && (
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-5">
              {/* Parameters */}
              <div>
                <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Parameters</h2>
                <div className="space-y-4">
                  <Slider
                    label="Amplitude (A)"
                    value={params.amplitude}
                    min={10} max={300} step={1}
                    display={`${params.amplitude} px`}
                    onChange={updateAmplitude}
                  />
                  <Slider
                    label="Frequency (f)"
                    value={params.frequency}
                    min={0.05} max={6} step={0.05}
                    display={`${params.frequency.toFixed(2)} Hz`}
                    onChange={f => setParams(p => ({ ...p, frequency: f }))}
                  />
                  <Slider
                    label="Spring Constant (k)"
                    value={params.springConstant}
                    min={1} max={500} step={1}
                    display={`${params.springConstant} N/m`}
                    onChange={k => setParams(p => ({ ...p, springConstant: k }))}
                  />
                  <Slider
                    label="Mass (m)"
                    value={params.mass}
                    min={0.1} max={50} step={0.1}
                    display={`${params.mass.toFixed(1)} kg`}
                    onChange={m => setParams(p => ({ ...p, mass: m }))}
                  />
                </div>
              </div>

              {/* Derived values */}
              <div className="border-t border-gray-200 pt-4">
                <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Derived</h2>
                <div className="space-y-2.5">
                  {[
                    { label: "ω (angular freq)", value: `${omega.toFixed(3)} rad/s` },
                    { label: "T (period)", value: `${period.toFixed(3)} s` },
                    { label: "E (total energy)", value: `${energy.toFixed(1)} J` },
                    { label: "Equation", value: "x = A·cos(ωt)" },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex justify-between items-start gap-2">
                      <span className="text-xs text-gray-500 leading-tight">{label}</span>
                      <span className="text-xs font-mono text-gray-900 text-right shrink-0">{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Vector legend */}
              {showVectors && (
                <div className="border-t border-gray-200 pt-4">
                  <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Vector Legend</h2>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-0.5 bg-green-600"/>
                      <span className="text-xs text-gray-600">Velocity (v)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-0.5 bg-red-600"/>
                      <span className="text-xs text-gray-600">Acceleration (a)</span>
                    </div>
                    <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                      Arrow length ∝ magnitude. At max displacement: v=0, a=max. At equilibrium: v=max, a=0.
                    </p>
                  </div>
                </div>
              )}

              <div className="border-t border-gray-200 pt-4">
                <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">About</h2>
                <p className="text-xs text-gray-400 leading-relaxed">
                  Mass on a frictionless surface with a spring. Perfectly elastic — energy is conserved indefinitely.
                  Restoring force: <span className="font-mono text-gray-700">F = -kx</span>.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex justify-between mb-1">
        <label className="text-xs text-gray-600">{label}</label>
        <span className="text-xs font-mono text-gray-900">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-full accent-gray-900"
      />
      <div className="flex justify-between text-[10px] text-gray-400 mt-0.5">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}
