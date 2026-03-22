import { useEffect, useRef, useState } from "react";

interface OscillatorParams {
  amplitude: number;
  frequency: number;
  mass: number;
  springConstant: number;
}

export default function SimpleHarmonicOscillator() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number>(0);
  const startTimeRef = useRef<number | null>(null);
  const [params, setParams] = useState<OscillatorParams>({
    amplitude: 120,
    frequency: 0.8,
    mass: 1.0,
    springConstant: 25,
  });
  const [time, setTime] = useState(0);
  const [position, setPosition] = useState(0);
  const [velocity, setVelocity] = useState(0);

  const paramsRef = useRef(params);
  paramsRef.current = params;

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
      if (startTimeRef.current === null) startTimeRef.current = ts;
      const elapsed = (ts - startTimeRef.current) / 1000;

      const { amplitude, frequency } = paramsRef.current;
      const omega = 2 * Math.PI * frequency;
      const x = amplitude * Math.cos(omega * elapsed);
      const v = -amplitude * omega * Math.sin(omega * elapsed);

      setTime(elapsed);
      setPosition(x);
      setVelocity(v);

      const W = canvas.width / dpr;
      const H = canvas.height / dpr;

      ctx.clearRect(0, 0, W, H);

      const topSection = H * 0.62;
      const graphSection = H - topSection;

      drawOscillator(ctx, W, topSection, x, amplitude);
      drawGraph(ctx, W, topSection, graphSection, elapsed, amplitude, omega);

      animFrameRef.current = requestAnimationFrame(draw);
    }

    animFrameRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      observer.disconnect();
    };
  }, []);

  function drawOscillator(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    x: number,
    amplitude: number
  ) {
    const centerX = W / 2;
    const wallX = centerX - amplitude - 60;
    const equilibriumX = centerX;
    const massX = equilibriumX + x;
    const springY = H * 0.45;
    const massRadius = 22;

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, W, H);

    const gradient = ctx.createLinearGradient(0, 0, W, H);
    gradient.addColorStop(0, "rgba(30, 41, 59, 0.8)");
    gradient.addColorStop(1, "rgba(15, 23, 42, 0.9)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(equilibriumX, springY - 80);
    ctx.lineTo(equilibriumX, springY + 80);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "#1e3a5f";
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 2;
    ctx.fillRect(wallX - 24, springY - 60, 24, 120);
    ctx.strokeRect(wallX - 24, springY - 60, 24, 120);

    const brickCount = 6;
    const brickH = 120 / brickCount;
    ctx.strokeStyle = "rgba(59, 130, 246, 0.3)";
    ctx.lineWidth = 1;
    for (let i = 0; i < brickCount; i++) {
      ctx.beginPath();
      ctx.moveTo(wallX - 24, springY - 60 + i * brickH);
      ctx.lineTo(wallX, springY - 60 + i * brickH);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    const springStartX = wallX;
    const springEndX = massX - massRadius;
    const springLen = springEndX - springStartX;
    const coils = 10;
    const coilSpacing = springLen / (coils * 2 + 2);
    const coilAmp = 10;

    const springGrad = ctx.createLinearGradient(springStartX, 0, springEndX, 0);
    springGrad.addColorStop(0, "#64748b");
    springGrad.addColorStop(0.5, "#94a3b8");
    springGrad.addColorStop(1, "#64748b");

    ctx.strokeStyle = springGrad;
    ctx.lineWidth = 2.5;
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

    const tension = Math.abs(x) / amplitude;
    const massGrad = ctx.createRadialGradient(
      massX - 8,
      springY - 8,
      2,
      massX,
      springY,
      massRadius
    );
    massGrad.addColorStop(0, `rgba(${lerp(147, 239, tension)}, ${lerp(197, 68, tension)}, ${lerp(253, 68, tension)}, 1)`);
    massGrad.addColorStop(0.6, `rgba(${lerp(109, 220, tension)}, ${lerp(40, 38, tension)}, ${lerp(217, 38, tension)}, 1)`);
    massGrad.addColorStop(1, `rgba(${lerp(76, 185, tension)}, ${lerp(29, 28, tension)}, ${lerp(190, 28, tension)}, 1)`);

    ctx.save();
    ctx.shadowColor = tension > 0.5 ? "rgba(239, 68, 68, 0.6)" : "rgba(139, 92, 246, 0.6)";
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.arc(massX, springY, massRadius, 0, Math.PI * 2);
    ctx.fillStyle = massGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.15)";
    ctx.beginPath();
    ctx.ellipse(massX - 6, springY - 8, 8, 5, -Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    const arrowLen = Math.abs(x) * 0.6;
    if (arrowLen > 5) {
      const dir = x > 0 ? 1 : -1;
      const arrowY = springY + massRadius + 22;
      ctx.strokeStyle = x > 0 ? "rgba(251, 191, 36, 0.9)" : "rgba(34, 211, 238, 0.9)";
      ctx.fillStyle = x > 0 ? "rgba(251, 191, 36, 0.9)" : "rgba(34, 211, 238, 0.9)";
      ctx.lineWidth = 2;
      ctx.shadowColor = x > 0 ? "rgba(251, 191, 36, 0.5)" : "rgba(34, 211, 238, 0.5)";
      ctx.shadowBlur = 8;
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

    ctx.save();
    ctx.fillStyle = "rgba(100, 116, 139, 0.7)";
    ctx.font = "11px 'Inter', monospace";
    ctx.textAlign = "center";
    ctx.fillText("equilibrium", equilibriumX, springY + massRadius + 52);
    ctx.restore();

    const trackY = springY + massRadius + 10;
    ctx.save();
    ctx.strokeStyle = "rgba(100, 116, 139, 0.4)";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(equilibriumX - amplitude, trackY);
    ctx.lineTo(equilibriumX + amplitude, trackY);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(100, 116, 139, 0.6)";
    [-amplitude, 0, amplitude].forEach((pos) => {
      ctx.beginPath();
      ctx.moveTo(equilibriumX + pos, trackY - 4);
      ctx.lineTo(equilibriumX + pos, trackY + 4);
      ctx.stroke();
    });
    ctx.restore();
  }

  function lerp(a: number, b: number, t: number) {
    return Math.round(a + (b - a) * t);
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

    ctx.fillStyle = "rgba(15, 23, 42, 0.95)";
    ctx.fillRect(0, offsetY, W, H);

    ctx.save();
    ctx.strokeStyle = "rgba(30, 41, 59, 0.8)";
    ctx.lineWidth = 1;
    const gridLines = 4;
    for (let i = 0; i <= gridLines; i++) {
      const gy = gY + (i / gridLines) * gH;
      ctx.beginPath();
      ctx.moveTo(gX, gy);
      ctx.lineTo(gX + gW, gy);
      ctx.stroke();
    }

    const timeWindow = 5;
    const steps = 8;
    ctx.strokeStyle = "rgba(51, 65, 85, 0.6)";
    for (let i = 0; i <= steps; i++) {
      const gx = gX + (i / steps) * gW;
      ctx.beginPath();
      ctx.moveTo(gx, gY);
      ctx.lineTo(gx, gY + gH);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "rgba(51, 65, 85, 0.9)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gX, gY);
    ctx.lineTo(gX, gY + gH);
    ctx.lineTo(gX + gW, gY + gH);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "rgba(99, 102, 241, 0.7)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(gX, gY + gH / 2);
    ctx.lineTo(gX + gW, gY + gH / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.save();
    const points = 300;
    const startT = elapsed - timeWindow;

    const posGrad = ctx.createLinearGradient(gX, 0, gX + gW, 0);
    posGrad.addColorStop(0, "rgba(139, 92, 246, 0.1)");
    posGrad.addColorStop(1, "rgba(139, 92, 246, 1)");

    ctx.strokeStyle = posGrad;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = "rgba(139, 92, 246, 0.5)";
    ctx.shadowBlur = 6;
    ctx.beginPath();

    for (let i = 0; i <= points; i++) {
      const t = startT + (i / points) * timeWindow;
      if (t < 0) continue;
      const px = amplitude * Math.cos(omega * t);
      const nx = gX + (i / points) * gW;
      const ny = gY + gH / 2 - (px / amplitude) * (gH / 2 - 5);
      if (i === 0 || t <= 0) ctx.moveTo(nx, ny);
      else ctx.lineTo(nx, ny);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();

    const curX = gX + gW;
    const curY = gY + gH / 2 - (amplitude * Math.cos(omega * elapsed) / amplitude) * (gH / 2 - 5);
    ctx.save();
    ctx.shadowColor = "rgba(139, 92, 246, 0.8)";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#a78bfa";
    ctx.beginPath();
    ctx.arc(curX, curY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "rgba(148, 163, 184, 0.9)";
    ctx.font = "11px 'Inter', monospace";
    ctx.textAlign = "right";
    ctx.fillText("+A", gX - 6, gY + 5 + 4);
    ctx.fillText("0", gX - 6, gY + gH / 2 + 4);
    ctx.fillText("-A", gX - 6, gY + gH - 4);

    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(100, 116, 139, 0.8)";
    ctx.fillText("x(t) = A·cos(ωt)", gX + gW / 2, offsetY + H - 4);

    ctx.fillStyle = "rgba(148, 163, 184, 0.7)";
    ctx.font = "10px 'Inter', monospace";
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
  const energy = 0.5 * params.springConstant * params.amplitude * params.amplitude;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 px-6 py-4 flex items-center gap-4">
        <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M1 8 C3 4, 5 4, 8 8 S13 12, 15 8" stroke="white" strokeWidth="2" strokeLinecap="round" fill="none"/>
          </svg>
        </div>
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Physics Simulations</h1>
          <p className="text-xs text-slate-400">Simple Harmonic Oscillator</p>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <main className="flex-1 flex flex-col p-4 gap-4 min-w-0">
          <div className="relative flex-1 rounded-xl overflow-hidden border border-slate-800 bg-slate-900" style={{ minHeight: 380 }}>
            <canvas
              ref={canvasRef}
              className="w-full h-full"
              style={{ display: "block" }}
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-lg px-4 py-3">
              <div className="text-xs text-slate-400 mb-1">Position</div>
              <div className="text-xl font-mono font-semibold text-violet-400">
                {position.toFixed(1)} <span className="text-sm text-slate-500">px</span>
              </div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-lg px-4 py-3">
              <div className="text-xs text-slate-400 mb-1">Velocity</div>
              <div className="text-xl font-mono font-semibold text-cyan-400">
                {velocity.toFixed(1)} <span className="text-sm text-slate-500">px/s</span>
              </div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-lg px-4 py-3">
              <div className="text-xs text-slate-400 mb-1">Time</div>
              <div className="text-xl font-mono font-semibold text-emerald-400">
                {time.toFixed(2)} <span className="text-sm text-slate-500">s</span>
              </div>
            </div>
          </div>
        </main>

        <aside className="w-72 border-l border-slate-800 bg-slate-900 p-5 flex flex-col gap-6 overflow-y-auto">
          <div>
            <h2 className="text-sm font-semibold text-slate-300 mb-4">Parameters</h2>

            <div className="space-y-5">
              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs text-slate-400">Amplitude (A)</label>
                  <span className="text-xs font-mono text-violet-400">{params.amplitude}px</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={160}
                  step={1}
                  value={params.amplitude}
                  onChange={e => setParams(p => ({ ...p, amplitude: Number(e.target.value) }))}
                  className="w-full accent-violet-500"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs text-slate-400">Frequency (f)</label>
                  <span className="text-xs font-mono text-violet-400">{params.frequency.toFixed(2)} Hz</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={3}
                  step={0.05}
                  value={params.frequency}
                  onChange={e => setParams(p => ({ ...p, frequency: Number(e.target.value) }))}
                  className="w-full accent-violet-500"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs text-slate-400">Spring Constant (k)</label>
                  <span className="text-xs font-mono text-violet-400">{params.springConstant} N/m</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={1}
                  value={params.springConstant}
                  onChange={e => setParams(p => ({ ...p, springConstant: Number(e.target.value) }))}
                  className="w-full accent-violet-500"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs text-slate-400">Mass (m)</label>
                  <span className="text-xs font-mono text-violet-400">{params.mass.toFixed(1)} kg</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={5}
                  step={0.1}
                  value={params.mass}
                  onChange={e => setParams(p => ({ ...p, mass: Number(e.target.value) }))}
                  className="w-full accent-violet-500"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-5">
            <h2 className="text-sm font-semibold text-slate-300 mb-4">Derived Values</h2>
            <div className="space-y-3">
              {[
                { label: "Angular Frequency (ω)", value: `${omega.toFixed(3)} rad/s` },
                { label: "Period (T)", value: `${period.toFixed(3)} s` },
                { label: "Total Energy (E)", value: `${energy.toFixed(1)} J` },
                { label: "Equation", value: `x(t) = A·cos(ωt)` },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-start gap-2">
                  <span className="text-xs text-slate-400 leading-tight">{label}</span>
                  <span className="text-xs font-mono text-cyan-400 text-right shrink-0">{value}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-800 pt-5">
            <h2 className="text-sm font-semibold text-slate-300 mb-3">About</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              A simple harmonic oscillator is a mass on a frictionless surface attached to a spring.
              With perfectly elastic collisions, energy is fully conserved and the motion repeats
              indefinitely. The restoring force obeys Hooke's law: <span className="font-mono text-violet-400">F = -kx</span>.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
