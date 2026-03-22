import { useEffect, useRef, useState, useCallback } from "react";

interface OscillatorParams {
  amplitude: number;
  frequency: number;
  mass: number;
  springConstant: number;
}

interface ReleaseState {
  x: number;
  t: number;
}

export default function SimpleHarmonicOscillator() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number>(0);
  const startTimeRef = useRef<number | null>(null);
  const pausedAtRef = useRef<number>(0);
  const isRunningRef = useRef<boolean>(true);

  // Physics start state: oscillation is x(t) = release.x * cos(ω * (t - release.t))
  const releaseRef = useRef<ReleaseState>({ x: 120, t: 0 });

  // Drag state
  const isDraggingRef = useRef<boolean>(false);
  const dragXRef = useRef<number>(0);
  const [isDragging, setIsDragging] = useState(false);

  // Ball geometry in CSS pixels — updated each frame for hit testing
  const ballCenterRef = useRef<{ cx: number; cy: number; r: number }>({ cx: 0, cy: 0, r: 22 });
  const equilibriumXRef = useRef<number>(0);
  const topSectionHRef = useRef<number>(0);

  const [isRunning, setIsRunning] = useState(true);
  const [params, setParams] = useState<OscillatorParams>({
    amplitude: 120,
    frequency: 0.8,
    mass: 1.0,
    springConstant: 25,
  });
  const [time, setTime] = useState(0);
  const [position, setPosition] = useState(0);
  const [velocity, setVelocity] = useState(0);
  const [cursor, setCursor] = useState<"default" | "grab" | "grabbing">("default");

  const paramsRef = useRef(params);
  paramsRef.current = params;

  // Get CSS-pixel coords from a mouse/touch event relative to canvas
  function canvasPos(canvas: HTMLCanvasElement, clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function getElapsed(ts: number): number {
    if (startTimeRef.current === null) return pausedAtRef.current;
    return pausedAtRef.current + (ts - startTimeRef.current) / 1000;
  }

  const drawFrame = useCallback((
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    elapsed: number,
    overrideX?: number
  ) => {
    const { amplitude, frequency } = paramsRef.current;
    const omega = 2 * Math.PI * frequency;

    let x: number;
    let v: number;
    if (overrideX !== undefined) {
      x = overrideX;
      v = 0;
    } else {
      const rel = releaseRef.current;
      const dt = elapsed - rel.t;
      x = rel.x * Math.cos(omega * dt);
      v = -rel.x * omega * Math.sin(omega * dt);
    }

    setTime(elapsed);
    setPosition(x);
    setVelocity(v);

    ctx.clearRect(0, 0, W, H);

    const topSection = H * 0.62;
    const graphSection = H - topSection;

    topSectionHRef.current = topSection;

    drawOscillator(ctx, W, topSection, x, amplitude, omega, elapsed);
    drawGraph(ctx, W, topSection, graphSection, elapsed, amplitude, omega);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;

    function resize() {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    function draw(ts: number) {
      if (!canvas || !ctx) return;

      if (startTimeRef.current === null && isRunningRef.current) {
        startTimeRef.current = ts;
      }

      const elapsed = getElapsed(ts);
      const W = canvas.width / dpr;
      const H = canvas.height / dpr;

      if (isDraggingRef.current) {
        drawFrame(ctx, W, H, elapsed, dragXRef.current);
      } else {
        if (isRunningRef.current) {
          drawFrame(ctx, W, H, elapsed);
        }
      }

      animFrameRef.current = requestAnimationFrame(draw);
    }

    animFrameRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      observer.disconnect();
    };
  }, [drawFrame]);

  // Mouse / touch event handlers
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    function hitTest(clientX: number, clientY: number): boolean {
      const { x, y } = canvasPos(canvas!, clientX, clientY);
      const { cx, cy, r } = ballCenterRef.current;
      return Math.hypot(x - cx, y - cy) <= r + 6; // +6px tolerance
    }

    function startDrag(clientX: number) {
      isDraggingRef.current = true;
      setIsDragging(true);
      setCursor("grabbing");
      const { x } = canvasPos(canvas!, clientX, 0);
      const eq = equilibriumXRef.current;
      const { amplitude } = paramsRef.current;
      dragXRef.current = Math.max(-amplitude, Math.min(amplitude, x - eq));
    }

    function moveDrag(clientX: number) {
      if (!isDraggingRef.current) return;
      const { x } = canvasPos(canvas!, clientX, 0);
      const eq = equilibriumXRef.current;
      const { amplitude } = paramsRef.current;
      dragXRef.current = Math.max(-amplitude, Math.min(amplitude, x - eq));
    }

    function endDrag(ts?: number) {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      setIsDragging(false);
      setCursor("default");

      // Compute current elapsed time
      const now = ts ?? performance.now();
      const elapsed =
        startTimeRef.current !== null
          ? pausedAtRef.current + (now - startTimeRef.current) / 1000
          : pausedAtRef.current;

      // Reset release state so oscillation starts from drag position
      releaseRef.current = { x: dragXRef.current, t: elapsed };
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
        // Update cursor on hover
        setCursor(hitTest(e.clientX, e.clientY) ? "grab" : "default");
      }
    }

    function onMouseUp(e: MouseEvent) {
      endDrag(performance.now());
    }

    function onTouchStart(e: TouchEvent) {
      const t = e.touches[0];
      if (!hitTest(t.clientX, t.clientY)) return;
      e.preventDefault();
      startDrag(t.clientX);
    }

    function onTouchMove(e: TouchEvent) {
      if (!isDraggingRef.current) return;
      e.preventDefault();
      moveDrag(e.touches[0].clientX);
    }

    function onTouchEnd() {
      endDrag(performance.now());
    }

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
      const now = performance.now();
      if (startTimeRef.current !== null) {
        pausedAtRef.current = pausedAtRef.current + (now - startTimeRef.current) / 1000;
      }
      startTimeRef.current = null;
    } else {
      isRunningRef.current = true;
      setIsRunning(true);
      startTimeRef.current = null; // will be set on next frame
    }
  }

  function drawOscillator(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    x: number,
    amplitude: number,
    _omega: number,
    _elapsed: number
  ) {
    const centerX = W / 2;
    const wallX = centerX - amplitude - 60;
    const equilibriumX = centerX;
    const massX = equilibriumX + x;
    const springY = H * 0.45;
    const massRadius = 22;

    // Store geometry for hit testing (CSS pixels = canvas coords here since we apply dpr transform)
    equilibriumXRef.current = equilibriumX;
    ballCenterRef.current = { cx: massX, cy: springY, r: massRadius };

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    // Equilibrium dashed line
    ctx.save();
    ctx.strokeStyle = "#999999";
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
    const brickCount = 6;
    const brickH = 120 / brickCount;
    ctx.strokeStyle = "#9ca3af";
    ctx.lineWidth = 1;
    for (let i = 0; i < brickCount; i++) {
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
    const coilAmp = 10;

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
    ctx.restore();

    // Mass (ball)
    ctx.save();
    // Slightly larger ring when dragging to give feedback
    if (isDraggingRef.current) {
      ctx.strokeStyle = "#7f1d1d";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(massX, springY, massRadius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(massX, springY, massRadius, 0, Math.PI * 2);
    ctx.fillStyle = "#dc2626";
    ctx.fill();
    ctx.strokeStyle = "#991b1b";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Highlight on ball
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.ellipse(massX - 6, springY - 8, 8, 5, -Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Force arrow (only when not dragging)
    if (!isDraggingRef.current) {
      ctx.save();
      const arrowLen = Math.abs(x) * 0.6;
      if (arrowLen > 5) {
        const dir = x > 0 ? 1 : -1;
        const arrowY = springY + massRadius + 22;
        ctx.strokeStyle = "#111827";
        ctx.fillStyle = "#111827";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(equilibriumX, arrowY);
        ctx.lineTo(equilibriumX + dir * arrowLen, arrowY);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(equilibriumX + dir * arrowLen, arrowY);
        ctx.lineTo(equilibriumX + dir * arrowLen - dir * 8, arrowY - 5);
        ctx.lineTo(equilibriumX + dir * arrowLen - dir * 8, arrowY + 5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Equilibrium label
    ctx.save();
    ctx.fillStyle = "#6b7280";
    ctx.font = "11px 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("equilibrium", equilibriumX, springY + massRadius + 52);
    ctx.restore();

    // Track line
    const trackY = springY + massRadius + 10;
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

    // "Drag me" hint — only when not yet dragged
    if (!isDraggingRef.current) {
      ctx.save();
      ctx.fillStyle = "rgba(107,114,128,0.6)";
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
    omega: number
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
    const gridLines = 4;
    for (let i = 0; i <= gridLines; i++) {
      const gy = gY + (i / gridLines) * gH;
      ctx.beginPath();
      ctx.moveTo(gX, gy);
      ctx.lineTo(gX + gW, gy);
      ctx.stroke();
    }
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const gx = gX + (i / steps) * gW;
      ctx.beginPath();
      ctx.moveTo(gx, gY);
      ctx.lineTo(gx, gY + gH);
      ctx.stroke();
    }
    ctx.restore();

    // Axes
    ctx.save();
    ctx.strokeStyle = "#374151";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gX, gY);
    ctx.lineTo(gX, gY + gH);
    ctx.lineTo(gX + gW, gY + gH);
    ctx.stroke();
    ctx.restore();

    // Zero line
    ctx.save();
    ctx.strokeStyle = "#9ca3af";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(gX, gY + gH / 2);
    ctx.lineTo(gX + gW, gY + gH / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Position curve
    ctx.save();
    const points = 300;
    const timeWindow = 5;
    const startT = elapsed - timeWindow;
    const rel = releaseRef.current;

    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 2;
    ctx.beginPath();
    let penDown = false;

    for (let i = 0; i <= points; i++) {
      const t = startT + (i / points) * timeWindow;
      if (t < 0) continue;
      // Use piecewise: before release use 0, after use release formula
      const dt = t - rel.t;
      const px = dt >= 0 ? rel.x * Math.cos(omega * dt) : 0;
      const nx = gX + (i / points) * gW;
      const ny = gY + gH / 2 - (px / amplitude) * (gH / 2 - 5);
      if (!penDown) { ctx.moveTo(nx, ny); penDown = true; }
      else ctx.lineTo(nx, ny);
    }
    ctx.stroke();
    ctx.restore();

    // Current position dot
    const rel2 = releaseRef.current;
    const curDt = elapsed - rel2.t;
    const curPx = isDraggingRef.current ? dragXRef.current : rel2.x * Math.cos(omega * curDt);
    const curX = gX + gW;
    const curY = gY + gH / 2 - (curPx / amplitude) * (gH / 2 - 5);
    ctx.save();
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(curX, curY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Labels
    ctx.save();
    ctx.fillStyle = "#374151";
    ctx.font = "11px 'Inter', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("+A", gX - 6, gY + 5 + 4);
    ctx.fillText("0", gX - 6, gY + gH / 2 + 4);
    ctx.fillText("-A", gX - 6, gY + gH - 4);

    ctx.textAlign = "center";
    ctx.fillStyle = "#6b7280";
    ctx.fillText("x(t) = A·cos(ωt)", gX + gW / 2, offsetY + H - 4);

    ctx.fillStyle = "#9ca3af";
    ctx.font = "10px 'Inter', sans-serif";
    for (let i = 0; i <= 5; i++) {
      const t = elapsed - timeWindow + (i / 5) * timeWindow;
      if (t < 0) continue;
      const gx = gX + (i / 5) * gW;
      ctx.fillText(`${t.toFixed(1)}s`, gx, gY + gH + 16);
    }
    ctx.restore();
  }

  const omega = 2 * Math.PI * params.frequency;
  const period = 1 / params.frequency;
  const currentAmp = Math.abs(releaseRef.current.x);
  const energy = 0.5 * params.springConstant * currentAmp * currentAmp;

  return (
    <div className="min-h-screen bg-white text-gray-900 flex flex-col">
      <header className="border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 rounded-lg bg-gray-900 flex items-center justify-center">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M1 8 C3 4, 5 4, 8 8 S13 12, 15 8" stroke="white" strokeWidth="2" strokeLinecap="round" fill="none"/>
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-semibold text-gray-900">Physics Simulations</h1>
            <p className="text-xs text-gray-500">Simple Harmonic Oscillator</p>
          </div>
        </div>
        <button
          onClick={togglePlayPause}
          className={`flex items-center gap-2 px-5 py-2 rounded-lg font-medium text-sm transition-colors border ${
            isRunning
              ? "bg-white text-gray-900 border-gray-300 hover:bg-gray-50"
              : "bg-gray-900 text-white border-gray-900 hover:bg-gray-700"
          }`}
        >
          {isRunning ? (
            <>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                <rect x="2" y="1" width="4" height="12" rx="1"/>
                <rect x="8" y="1" width="4" height="12" rx="1"/>
              </svg>
              Pause
            </>
          ) : (
            <>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                <polygon points="2,1 13,7 2,13"/>
              </svg>
              Resume
            </>
          )}
        </button>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <main className="flex-1 flex flex-col p-4 gap-4 min-w-0">
          <div
            className="relative flex-1 rounded-xl overflow-hidden border border-gray-200 bg-white"
            style={{ minHeight: 380 }}
          >
            <canvas
              ref={canvasRef}
              className="w-full h-full"
              style={{ display: "block", cursor }}
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
              <div className="text-xs text-gray-500 mb-1">Position</div>
              <div className="text-xl font-mono font-semibold text-gray-900">
                {position.toFixed(1)} <span className="text-sm text-gray-400">px</span>
              </div>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
              <div className="text-xs text-gray-500 mb-1">Velocity</div>
              <div className="text-xl font-mono font-semibold text-gray-900">
                {velocity.toFixed(1)} <span className="text-sm text-gray-400">px/s</span>
              </div>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
              <div className="text-xs text-gray-500 mb-1">Time</div>
              <div className="text-xl font-mono font-semibold text-gray-900">
                {time.toFixed(2)} <span className="text-sm text-gray-400">s</span>
              </div>
            </div>
          </div>
        </main>

        <aside className="w-72 border-l border-gray-200 bg-gray-50 p-5 flex flex-col gap-6 overflow-y-auto">
          <div>
            <h2 className="text-sm font-semibold text-gray-800 mb-4">Parameters</h2>

            <div className="space-y-5">
              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs text-gray-600">Amplitude (A)</label>
                  <span className="text-xs font-mono text-gray-900">{params.amplitude}px</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={160}
                  step={1}
                  value={params.amplitude}
                  onChange={e => {
                    const a = Number(e.target.value);
                    setParams(p => ({ ...p, amplitude: a }));
                    releaseRef.current = { x: a, t: pausedAtRef.current + (startTimeRef.current !== null ? (performance.now() - startTimeRef.current) / 1000 : 0) };
                  }}
                  className="w-full accent-gray-900"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs text-gray-600">Frequency (f)</label>
                  <span className="text-xs font-mono text-gray-900">{params.frequency.toFixed(2)} Hz</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={3}
                  step={0.05}
                  value={params.frequency}
                  onChange={e => setParams(p => ({ ...p, frequency: Number(e.target.value) }))}
                  className="w-full accent-gray-900"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs text-gray-600">Spring Constant (k)</label>
                  <span className="text-xs font-mono text-gray-900">{params.springConstant} N/m</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={1}
                  value={params.springConstant}
                  onChange={e => setParams(p => ({ ...p, springConstant: Number(e.target.value) }))}
                  className="w-full accent-gray-900"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs text-gray-600">Mass (m)</label>
                  <span className="text-xs font-mono text-gray-900">{params.mass.toFixed(1)} kg</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={5}
                  step={0.1}
                  value={params.mass}
                  onChange={e => setParams(p => ({ ...p, mass: Number(e.target.value) }))}
                  className="w-full accent-gray-900"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-gray-200 pt-5">
            <h2 className="text-sm font-semibold text-gray-800 mb-4">Derived Values</h2>
            <div className="space-y-3">
              {[
                { label: "Angular Frequency (ω)", value: `${omega.toFixed(3)} rad/s` },
                { label: "Period (T)", value: `${period.toFixed(3)} s` },
                { label: "Total Energy (E)", value: `${energy.toFixed(1)} J` },
                { label: "Equation", value: `x(t) = A·cos(ωt)` },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-start gap-2">
                  <span className="text-xs text-gray-500 leading-tight">{label}</span>
                  <span className="text-xs font-mono text-gray-900 text-right shrink-0">{value}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-gray-200 pt-5">
            <h2 className="text-sm font-semibold text-gray-800 mb-3">About</h2>
            <p className="text-xs text-gray-500 leading-relaxed">
              A simple harmonic oscillator is a mass on a frictionless surface attached to a spring.
              With perfectly elastic collisions, energy is fully conserved and the motion repeats
              indefinitely. The restoring force obeys Hooke's law:{" "}
              <span className="font-mono text-gray-900">F = -kx</span>.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
