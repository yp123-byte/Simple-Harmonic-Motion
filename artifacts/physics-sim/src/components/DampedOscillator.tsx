import { useEffect, useRef, useState } from "react";

interface Params {
  amplitude: number;
  frequency: number;
  mass: number;
  springConstant: number;
  zeta: number;
}

interface Release {
  x: number;
  v: number;
  t: number;
}

function dampedState(x0: number, v0: number, w0: number, z: number, dt: number): { x: number; v: number } {
  if (dt < 0) dt = 0;
  if (z < 1e-6) {
    return { x: x0 * Math.cos(w0 * dt) + (v0 / w0) * Math.sin(w0 * dt), v: -x0 * w0 * Math.sin(w0 * dt) + v0 * Math.cos(w0 * dt) };
  }
  const a = z * w0;
  if (Math.abs(z - 1) < 1e-3) {
    const e = Math.exp(-a * dt);
    return { x: e * (x0 + (v0 + a * x0) * dt), v: e * ((v0 + a * x0) * (1 - a * dt) - a * x0) };
  }
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z), e = Math.exp(-a * dt);
    const B1 = x0, B2 = (v0 + a * x0) / wd;
    return {
      x: e * (B1 * Math.cos(wd * dt) + B2 * Math.sin(wd * dt)),
      v: e * ((-a * B1 + wd * B2) * Math.cos(wd * dt) + (-wd * B1 - a * B2) * Math.sin(wd * dt)),
    };
  }
  const g = w0 * Math.sqrt(z * z - 1), r1 = -a + g, r2 = -a - g, D = r1 - r2;
  const C1 = (v0 - r2 * x0) / D, C2 = (r1 * x0 - v0) / D;
  return { x: C1 * Math.exp(r1 * dt) + C2 * Math.exp(r2 * dt), v: C1 * r1 * Math.exp(r1 * dt) + C2 * r2 * Math.exp(r2 * dt) };
}

function regime(z: number) {
  if (z < 0.05) return { label: "Undamped", color: "#6b7280" };
  if (z < 0.97) return { label: "Underdamped", color: "#2563eb" };
  if (z <= 1.03) return { label: "Critically Damped", color: "#d97706" };
  return { label: "Overdamped", color: "#dc2626" };
}

export default function DampedOscillator() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef(0);
  const startTRef = useRef<number | null>(null);
  const pausedAtRef = useRef(0);
  const runningRef = useRef(true);
  const releaseRef = useRef<Release>({ x: 120, v: 0, t: 0 });
  const draggingRef = useRef(false);
  const dragXRef = useRef(0);
  const ballRef = useRef({ cx: 0, cy: 0, r: 22 });
  const eqXRef = useRef(0);
  const showVecRef = useRef(true);
  const paramsRef = useRef<Params>({ amplitude: 120, frequency: 0.8, mass: 1.0, springConstant: 25, zeta: 0.1 });

  const [isRunning, setIsRunning] = useState(true);
  const [showVec, setShowVec] = useState(true);
  const [isOpen, setIsOpen] = useState(true);
  const [params, setParams] = useState<Params>({ amplitude: 120, frequency: 0.8, mass: 1.0, springConstant: 25, zeta: 0.1 });
  const [cursor, setCursor] = useState<"default" | "grab" | "grabbing">("default");
  paramsRef.current = params;

  function getElapsed(ts: number) {
    if (startTRef.current === null) return pausedAtRef.current;
    return pausedAtRef.current + (ts - startTRef.current) / 1000;
  }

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
        if (startTRef.current === null && runningRef.current) startTRef.current = ts;
        const elapsed = getElapsed(ts);
        const W = canvas.width / dpr, H = canvas.height / dpr;
        if (W < 10 || H < 10) { rafRef.current = requestAnimationFrame(frame); return; }
        const { amplitude, frequency, zeta } = paramsRef.current;
        const w0 = 2 * Math.PI * Math.max(frequency, 0.01);
        const rel = releaseRef.current;
        let x: number, v: number, a: number;
        if (draggingRef.current) {
          x = dragXRef.current; v = 0; a = -w0 * w0 * x;
        } else {
          const dt = runningRef.current ? elapsed - rel.t : pausedAtRef.current - rel.t;
          const s = dampedState(rel.x, rel.v, w0, zeta, dt);
          x = s.x; v = s.v; a = -w0 * w0 * x - 2 * zeta * w0 * v;
        }
        if (!isFinite(x)) x = 0; if (!isFinite(v)) v = 0; if (!isFinite(a)) a = 0;
        ctx.clearRect(0, 0, W, H);
        const top = H * 0.62, bot = H - top;
        drawSim(ctx, W, top, x, v, a, amplitude, w0, zeta);
        drawGraph(ctx, W, top, bot, elapsed, amplitude, w0, zeta, rel);
      } catch (e) { console.warn(e); }
      rafRef.current = requestAnimationFrame(frame);
    }
    rafRef.current = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(rafRef.current); cancelAnimationFrame(resizeRaf); ro.disconnect(); };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    function pos(cx: number, cy: number) { const r = canvas.getBoundingClientRect(); return { x: cx - r.left, y: cy - r.top }; }
    function hit(cx: number, cy: number) { const { x, y } = pos(cx, cy); const { cx: bx, cy: by, r } = ballRef.current; return Math.hypot(x - bx, y - by) <= r + 6; }
    function elapsedNow() { const now = performance.now(); return startTRef.current !== null ? pausedAtRef.current + (now - startTRef.current) / 1000 : pausedAtRef.current; }
    function startDrag(cx: number) { draggingRef.current = true; setCursor("grabbing"); const { x } = pos(cx, 0); dragXRef.current = Math.max(-paramsRef.current.amplitude, Math.min(paramsRef.current.amplitude, x - eqXRef.current)); }
    function moveDrag(cx: number) { if (!draggingRef.current) return; const { x } = pos(cx, 0); dragXRef.current = Math.max(-paramsRef.current.amplitude, Math.min(paramsRef.current.amplitude, x - eqXRef.current)); }
    function endDrag() { if (!draggingRef.current) return; draggingRef.current = false; setCursor("default"); releaseRef.current = { x: dragXRef.current, v: 0, t: elapsedNow() }; }
    const onMD = (e: MouseEvent) => { if (hit(e.clientX, e.clientY)) { e.preventDefault(); startDrag(e.clientX); } };
    const onMM = (e: MouseEvent) => { if (draggingRef.current) moveDrag(e.clientX); else setCursor(hit(e.clientX, e.clientY) ? "grab" : "default"); };
    const onMU = () => endDrag();
    const onTS = (e: TouchEvent) => { if (hit(e.touches[0].clientX, e.touches[0].clientY)) { e.preventDefault(); startDrag(e.touches[0].clientX); } };
    const onTM = (e: TouchEvent) => { if (!draggingRef.current) return; e.preventDefault(); moveDrag(e.touches[0].clientX); };
    const onTE = () => endDrag();
    canvas.addEventListener("mousedown", onMD); window.addEventListener("mousemove", onMM); window.addEventListener("mouseup", onMU);
    canvas.addEventListener("touchstart", onTS, { passive: false }); canvas.addEventListener("touchmove", onTM, { passive: false }); canvas.addEventListener("touchend", onTE);
    return () => { canvas.removeEventListener("mousedown", onMD); window.removeEventListener("mousemove", onMM); window.removeEventListener("mouseup", onMU); canvas.removeEventListener("touchstart", onTS); canvas.removeEventListener("touchmove", onTM); canvas.removeEventListener("touchend", onTE); };
  }, []);

  function drawArrow(ctx: CanvasRenderingContext2D, fx: number, y: number, len: number, color: string, lbl: string) {
    if (Math.abs(len) < 2) return;
    const dir = len > 0 ? 1 : -1, abs = Math.abs(len), tx = fx + len;
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(fx, y); ctx.lineTo(tx, y); ctx.stroke();
    const hl = Math.min(8, abs * 0.4);
    ctx.beginPath(); ctx.moveTo(tx, y); ctx.lineTo(tx - dir * hl, y - 5); ctx.lineTo(tx - dir * hl, y + 5); ctx.closePath(); ctx.fill();
    ctx.font = "bold 10px 'Inter',sans-serif"; ctx.textAlign = dir > 0 ? "left" : "right";
    ctx.fillText(lbl, tx + dir * 4, y - 6); ctx.restore();
  }

  function drawSim(ctx: CanvasRenderingContext2D, W: number, H: number, x: number, v: number, a: number, amplitude: number, w0: number, zeta: number) {
    const cxC = W / 2, wallX = cxC - amplitude - 60, eqX = cxC, massX = eqX + x, springY = H * 0.42, r = 22;
    eqXRef.current = eqX; ballRef.current = { cx: massX, cy: springY, r };

    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);

    // Regime label
    const reg = regime(zeta);
    ctx.save(); ctx.fillStyle = reg.color; ctx.font = "bold 11px 'Inter',sans-serif"; ctx.textAlign = "center";
    ctx.fillText(reg.label, W / 2, 18); ctx.restore();

    // Equilibrium line
    ctx.save(); ctx.strokeStyle = "#d1d5db"; ctx.lineWidth = 1; ctx.setLineDash([4, 8]);
    ctx.beginPath(); ctx.moveTo(eqX, springY - 80); ctx.lineTo(eqX, springY + 80); ctx.stroke();
    ctx.setLineDash([]); ctx.restore();

    // Wall
    ctx.save(); ctx.fillStyle = "#d1d5db"; ctx.strokeStyle = "#374151"; ctx.lineWidth = 2;
    ctx.fillRect(wallX - 24, springY - 60, 24, 120); ctx.strokeRect(wallX - 24, springY - 60, 24, 120);
    ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(wallX - 24, springY - 60 + i * 20); ctx.lineTo(wallX, springY - 60 + i * 20); ctx.stroke(); }
    ctx.restore();

    // Spring
    ctx.save();
    const sX = wallX, eX = massX - r, sLen = eX - sX, coils = 10, sp = sLen / (coils * 2 + 2);
    if (sp > 0) {
      const ca = Math.min(10, sp * 0.8);
      ctx.strokeStyle = "#374151"; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(sX, springY); ctx.lineTo(sX + sp, springY);
      for (let i = 0; i < coils; i++) {
        const x0 = sX + sp + i * 2 * sp;
        ctx.lineTo(x0 + sp * 0.5, springY - ca); ctx.lineTo(x0 + sp, springY + ca);
        ctx.lineTo(x0 + sp * 1.5, springY - ca); ctx.lineTo(x0 + 2 * sp, springY);
      }
      ctx.lineTo(eX, springY); ctx.stroke();
    } else {
      ctx.strokeStyle = "#374151"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(sX, springY); ctx.lineTo(Math.max(sX, eX), springY); ctx.stroke();
    }
    ctx.restore();

    if (draggingRef.current) { ctx.save(); ctx.strokeStyle = "#7f1d1d"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(massX, springY, r + 5, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }

    ctx.save(); ctx.beginPath(); ctx.arc(massX, springY, r, 0, Math.PI * 2);
    ctx.fillStyle = "#dc2626"; ctx.fill(); ctx.strokeStyle = "#991b1b"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.beginPath(); ctx.ellipse(massX - 6, springY - 8, 8, 5, -Math.PI / 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (showVecRef.current) {
      const rel = releaseRef.current;
      const maxAmp = Math.abs(rel.x) || amplitude;
      const maxV = maxAmp * w0, maxA = maxAmp * w0 * w0, maxLen = Math.min(amplitude * 0.85, 120);
      drawArrow(ctx, massX, springY + r + 22, maxV > 0 ? (v / maxV) * maxLen : 0, "#16a34a", "v");
      drawArrow(ctx, massX, springY + r + 46, maxA > 0 ? (a / maxA) * maxLen : 0, "#dc2626", "a");
    }

    const vecOff = showVecRef.current ? 72 : 28;
    ctx.save(); ctx.fillStyle = "#9ca3af"; ctx.font = "10px 'Inter',sans-serif"; ctx.textAlign = "center";
    ctx.fillText("equilibrium", eqX, springY + r + vecOff); ctx.restore();
    const trackY = springY + r + (showVecRef.current ? 62 : 18);
    ctx.save(); ctx.strokeStyle = "#d1d5db"; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(eqX - amplitude, trackY); ctx.lineTo(eqX + amplitude, trackY); ctx.stroke();
    ctx.setLineDash([]); ctx.strokeStyle = "#9ca3af";
    [-amplitude, 0, amplitude].forEach(p => { ctx.beginPath(); ctx.moveTo(eqX + p, trackY - 4); ctx.lineTo(eqX + p, trackY + 4); ctx.stroke(); });
    ctx.restore();
    if (!draggingRef.current) { ctx.save(); ctx.fillStyle = "rgba(107,114,128,0.5)"; ctx.font = "10px 'Inter',sans-serif"; ctx.textAlign = "center"; ctx.fillText("drag to reposition", massX, springY - r - 10); ctx.restore(); }
  }

  function drawGraph(ctx: CanvasRenderingContext2D, W: number, oY: number, H: number, elapsed: number, amplitude: number, w0: number, zeta: number, rel: Release) {
    const pL = 52, pR = 18, pT = 18, pB = 28;
    const gW = W - pL - pR, gH = H - pT - pB, gX = pL, gY = oY + pT;
    ctx.fillStyle = "#f9fafb"; ctx.fillRect(0, oY, W, H);
    ctx.save(); ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = gY + (i / 4) * gH; ctx.beginPath(); ctx.moveTo(gX, y); ctx.lineTo(gX + gW, y); ctx.stroke(); }
    for (let i = 0; i <= 8; i++) { const x = gX + (i / 8) * gW; ctx.beginPath(); ctx.moveTo(x, gY); ctx.lineTo(x, gY + gH); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.strokeStyle = "#374151"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(gX, gY); ctx.lineTo(gX, gY + gH); ctx.lineTo(gX + gW, gY + gH); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 1; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.moveTo(gX, gY + gH / 2); ctx.lineTo(gX + gW, gY + gH / 2); ctx.stroke(); ctx.setLineDash([]); ctx.restore();

    const tw = 8, startT = elapsed - tw;
    const dispAmp = Math.max(Math.abs(rel.x), amplitude, 1);

    // Envelope lines
    if (zeta > 0.02 && zeta < 3) {
      ctx.save(); ctx.strokeStyle = "#d1d5db"; ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
      const alpha = zeta * w0;
      for (const sign of [1, -1]) {
        ctx.beginPath(); let penDown = false;
        for (let i = 0; i <= 400; i++) {
          const t = startT + (i / 400) * tw;
          if (t < 0) continue;
          const dt = t - rel.t;
          if (dt < 0) continue;
          const env = Math.abs(rel.x) * Math.exp(-alpha * dt);
          const nx = gX + (i / 400) * gW, ny = gY + gH / 2 - sign * (env / dispAmp) * (gH / 2 - 4);
          if (!penDown) { ctx.moveTo(nx, ny); penDown = true; } else ctx.lineTo(nx, ny);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]); ctx.restore();
    }

    // Position curve
    ctx.save(); ctx.strokeStyle = "#111827"; ctx.lineWidth = 2; ctx.beginPath(); let down = false;
    for (let i = 0; i <= 400; i++) {
      const t = startT + (i / 400) * tw;
      if (t < 0) continue;
      const dt = t - rel.t;
      const px = dt >= 0 ? dampedState(rel.x, rel.v, w0, zeta, dt).x : 0;
      const nx = gX + (i / 400) * gW, ny = gY + gH / 2 - (px / dispAmp) * (gH / 2 - 4);
      if (!isFinite(ny)) continue;
      if (!down) { ctx.moveTo(nx, ny); down = true; } else ctx.lineTo(nx, ny);
    }
    ctx.stroke(); ctx.restore();

    // Current dot
    const curDt = elapsed - rel.t;
    const curPx = draggingRef.current ? dragXRef.current : dampedState(rel.x, rel.v, w0, zeta, Math.max(0, curDt)).x;
    if (isFinite(curPx)) {
      const curY = gY + gH / 2 - (curPx / dispAmp) * (gH / 2 - 4);
      ctx.save(); ctx.fillStyle = "#dc2626"; ctx.beginPath(); ctx.arc(gX + gW, curY, 5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }

    ctx.save(); ctx.fillStyle = "#374151"; ctx.font = "11px 'Inter',sans-serif"; ctx.textAlign = "right";
    ctx.fillText("+A₀", gX - 5, gY + 9); ctx.fillText("0", gX - 5, gY + gH / 2 + 4); ctx.fillText("-A₀", gX - 5, gY + gH - 2);
    ctx.textAlign = "center"; ctx.fillStyle = "#6b7280"; ctx.fillText("x(t) = A·e⁻ᵞᵗ·cos(ωt)", gX + gW / 2, oY + H - 4);
    ctx.fillStyle = "#9ca3af"; ctx.font = "10px 'Inter',sans-serif";
    for (let i = 0; i <= 5; i++) {
      const t = elapsed - tw + (i / 5) * tw; if (t < 0) continue;
      ctx.fillText(`${t.toFixed(1)}s`, gX + (i / 5) * gW, gY + gH + 16);
    }
    ctx.restore();
  }

  function togglePlay() {
    if (runningRef.current) {
      runningRef.current = false; setIsRunning(false);
      if (startTRef.current !== null) pausedAtRef.current += (performance.now() - startTRef.current) / 1000;
      startTRef.current = null;
    } else { runningRef.current = true; setIsRunning(true); startTRef.current = null; }
  }

  function updateAmplitude(a: number) {
    setParams(p => ({ ...p, amplitude: a }));
    const now = performance.now();
    const el = startTRef.current !== null ? pausedAtRef.current + (now - startTRef.current) / 1000 : pausedAtRef.current;
    releaseRef.current = { x: a, v: 0, t: el };
  }

  function resetSim() {
    const now = performance.now();
    const el = startTRef.current !== null ? pausedAtRef.current + (now - startTRef.current) / 1000 : pausedAtRef.current;
    releaseRef.current = { x: params.amplitude, v: 0, t: el };
  }

  const w0 = 2 * Math.PI * params.frequency;
  const wd = params.zeta < 1 ? w0 * Math.sqrt(1 - params.zeta * params.zeta) : 0;
  const tau = params.zeta > 0 ? 1 / (params.zeta * w0) : Infinity;
  const reg = regime(params.zeta);

  return (
    <div className="h-full flex flex-col bg-white text-gray-900">
      <div className="border-b border-gray-200 px-4 py-2 flex items-center justify-end gap-2 shrink-0">
        <button onClick={resetSim} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors">
          ↺ Reset
        </button>
        <button onClick={() => { showVecRef.current = !showVecRef.current; setShowVec(v => !v); }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${showVec ? "bg-white border-gray-300 text-gray-700 hover:bg-gray-50" : "bg-gray-100 border-gray-200 text-gray-400"}`}>
          <span className="w-2 h-2 rounded-full bg-green-600 inline-block"/><span className="w-2 h-2 rounded-full bg-red-600 inline-block"/>
          {showVec ? "Vectors on" : "Vectors off"}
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

        <aside className={`flex flex-col border-l border-gray-200 bg-gray-50 transition-all duration-200 shrink-0 ${isOpen ? "" : ""}`} style={{ width: isOpen ? 272 : 40 }}>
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
                  <Slider label="Amplitude (A)" value={params.amplitude} min={10} max={300} step={1} display={`${params.amplitude} px`} onChange={updateAmplitude}/>
                  <Slider label="Frequency (f)" value={params.frequency} min={0.05} max={6} step={0.05} display={`${params.frequency.toFixed(2)} Hz`} onChange={f => setParams(p => ({ ...p, frequency: f }))}/>
                  <Slider label="Spring constant (k)" value={params.springConstant} min={1} max={500} step={1} display={`${params.springConstant} N/m`} onChange={k => setParams(p => ({ ...p, springConstant: k }))}/>
                  <Slider label="Mass (m)" value={params.mass} min={0.1} max={50} step={0.1} display={`${params.mass.toFixed(1)} kg`} onChange={m => setParams(p => ({ ...p, mass: m }))}/>
                  <div>
                    <div className="flex justify-between mb-1">
                      <label className="text-xs text-gray-600">Damping ratio (ζ)</label>
                      <span className="text-xs font-mono" style={{ color: reg.color }}>{params.zeta.toFixed(2)} — {reg.label}</span>
                    </div>
                    <input type="range" min={0} max={2} step={0.01} value={params.zeta} onChange={e => { setParams(p => ({ ...p, zeta: Number(e.target.value) })); resetSim(); }} className="w-full accent-gray-900"/>
                    <div className="flex justify-between text-[10px] text-gray-400 mt-0.5">
                      <span>0 (none)</span><span>1 (critical)</span><span>2 (heavy)</span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="border-t border-gray-200 pt-4">
                <h2 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Derived</h2>
                <div className="space-y-2">
                  {[
                    ["ω₀ (natural)", `${w0.toFixed(3)} rad/s`],
                    ["ωd (damped)", params.zeta < 1 ? `${wd.toFixed(3)} rad/s` : "—"],
                    ["τ (time const)", isFinite(tau) ? `${tau.toFixed(3)} s` : "∞"],
                    ["Regime", reg.label],
                  ].map(([l, v]) => (
                    <div key={l} className="flex justify-between gap-2">
                      <span className="text-xs text-gray-500">{l}</span>
                      <span className="text-xs font-mono text-gray-900 text-right shrink-0">{v}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="border-t border-gray-200 pt-4">
                <h2 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">About</h2>
                <p className="text-[10px] text-gray-400 leading-relaxed">
                  Energy dissipates over time via damping force <span className="font-mono text-gray-600">F = -bẋ</span>. ζ=1 is the minimum damping to prevent oscillation. The grey dashed lines show the decaying amplitude envelope.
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
