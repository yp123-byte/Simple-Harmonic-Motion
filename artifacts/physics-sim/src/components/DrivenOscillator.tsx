import { useEffect, useRef, useState } from "react";

interface Params {
  f0: number;
  fDrive: number;
  zeta: number;
  A0: number;
}

export default function DrivenOscillator() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef(0);
  const startTRef = useRef<number | null>(null);
  const paramsRef = useRef<Params>({ f0: 1.0, fDrive: 0.8, zeta: 0.1, A0: 100 });

  const [params, setParams] = useState<Params>({ f0: 1.0, fDrive: 0.8, zeta: 0.1, A0: 100 });
  const [isRunning, setIsRunning] = useState(true);
  const [isOpen, setIsOpen] = useState(true);
  const isRunningRef = useRef(true);
  const pausedAtRef = useRef(0);
  paramsRef.current = params;

  function getElapsed(ts: number) {
    if (startTRef.current === null) return pausedAtRef.current;
    return pausedAtRef.current + (ts - startTRef.current) / 1000;
  }

  function steadyState(p: Params, t: number) {
    const w0 = 2 * Math.PI * p.f0;
    const wd = 2 * Math.PI * p.fDrive;
    const r = wd / Math.max(w0, 0.001);
    const denom = Math.sqrt((1 - r * r) ** 2 + (2 * p.zeta * r) ** 2);
    const Xp = p.A0 / Math.max(denom, 1e-6);
    const phi = Math.atan2(2 * p.zeta * r, 1 - r * r);
    const x = Xp * Math.cos(wd * t - phi);
    const v = -Xp * wd * Math.sin(wd * t - phi);
    const a = -Xp * wd * wd * Math.cos(wd * t - phi);
    return { x: isFinite(x) ? x : 0, v: isFinite(v) ? v : 0, a: isFinite(a) ? a : 0, Xp: isFinite(Xp) ? Xp : 0, phi, dmf: 1 / Math.max(denom, 1e-6) };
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
        if (startTRef.current === null && isRunningRef.current) startTRef.current = ts;
        const elapsed = getElapsed(ts);
        const W = canvas.width / dpr, H = canvas.height / dpr;
        if (W < 10 || H < 10) { rafRef.current = requestAnimationFrame(frame); return; }
        const p = paramsRef.current;
        const { x, v, a, Xp, phi, dmf } = steadyState(p, elapsed);
        ctx.clearRect(0, 0, W, H);
        const simH = H * 0.55, graphH = H - simH;
        drawSim(ctx, W, simH, x, v, a, Xp, p);
        drawGraphs(ctx, W, simH, graphH, elapsed, p, phi, dmf);
      } catch (e) { console.warn(e); }
      rafRef.current = requestAnimationFrame(frame);
    }
    rafRef.current = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(rafRef.current); cancelAnimationFrame(resizeRaf); ro.disconnect(); };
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

  function drawSim(ctx: CanvasRenderingContext2D, W: number, H: number, x: number, v: number, a: number, Xp: number, p: Params) {
    const amplitude = Math.min(Math.max(Xp, p.A0 * 0.5), p.A0 * 6, W * 0.35);
    const eqX = W / 2, wallX = eqX - amplitude - 60, massX = eqX + x;
    const springY = H * 0.45, r = 22;

    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);

    // Resonance indicator
    const w0 = 2 * Math.PI * p.f0, wd = 2 * Math.PI * p.fDrive;
    const ratio = wd / Math.max(w0, 0.001);
    const dmf = 1 / Math.sqrt((1 - ratio * ratio) ** 2 + (2 * p.zeta * ratio) ** 2);
    const isNearResonance = Math.abs(ratio - 1) < 0.05 && p.zeta < 0.3;
    if (isNearResonance) {
      ctx.save(); ctx.fillStyle = "rgba(239,68,68,0.08)"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#dc2626"; ctx.font = "bold 12px 'Inter',sans-serif"; ctx.textAlign = "center";
      ctx.fillText("⚡ Resonance!", W / 2, 20); ctx.restore();
    } else {
      ctx.save(); ctx.fillStyle = "#9ca3af"; ctx.font = "11px 'Inter',sans-serif"; ctx.textAlign = "center";
      ctx.fillText(`DMF = ${dmf.toFixed(2)}  |  f_d/f₀ = ${ratio.toFixed(2)}`, W / 2, 18); ctx.restore();
    }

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

    // Mass
    ctx.save(); ctx.beginPath(); ctx.arc(massX, springY, r, 0, Math.PI * 2);
    ctx.fillStyle = "#dc2626"; ctx.fill(); ctx.strokeStyle = "#991b1b"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.beginPath(); ctx.ellipse(massX - 6, springY - 8, 8, 5, -Math.PI / 4, 0, Math.PI * 2); ctx.fill(); ctx.restore();

    // Driving force arrow (orange/amber) above the mass
    const maxForce = p.A0 * (2 * Math.PI * p.fDrive) ** 2;
    const F = -Xp * (2 * Math.PI * p.fDrive) ** 2 * Math.cos(2 * Math.PI * p.fDrive * 0);
    const forceLen = Math.min(100, maxForce > 0 ? (F / maxForce) * 80 : 0);
    if (Math.abs(forceLen) > 2) {
      const dir = forceLen > 0 ? 1 : -1, abs = Math.abs(forceLen), fx = massX, fy = springY - r - 18, tx = fx + forceLen;
      ctx.save(); ctx.strokeStyle = "#d97706"; ctx.fillStyle = "#d97706"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, fy); ctx.stroke();
      const hl = Math.min(8, abs * 0.4);
      ctx.beginPath(); ctx.moveTo(tx, fy); ctx.lineTo(tx - dir * hl, fy - 5); ctx.lineTo(tx - dir * hl, fy + 5); ctx.closePath(); ctx.fill();
      ctx.font = "bold 10px 'Inter',sans-serif"; ctx.textAlign = dir > 0 ? "left" : "right"; ctx.fillText("F(t)", tx + dir * 4, fy - 6); ctx.restore();
    }

    // Velocity + acceleration arrows
    const maxV = Math.max(Xp * 2 * Math.PI * p.fDrive, 1), maxA = Math.max(Xp * (2 * Math.PI * p.fDrive) ** 2, 1);
    drawArrow(ctx, massX, springY + r + 20, (v / maxV) * 80, "#16a34a", "v");
    drawArrow(ctx, massX, springY + r + 42, (a / maxA) * 80, "#dc2626", "a");

    // Equilibrium label
    ctx.save(); ctx.fillStyle = "#9ca3af"; ctx.font = "10px 'Inter',sans-serif"; ctx.textAlign = "center";
    ctx.fillText("equilibrium", eqX, springY + r + 62); ctx.restore();
  }

  function drawGraphs(ctx: CanvasRenderingContext2D, W: number, oY: number, H: number, elapsed: number, p: Params, _phi: number, _dmf: number) {
    ctx.fillStyle = "#f9fafb"; ctx.fillRect(0, oY, W, H);

    const divX = W * 0.58;

    // ── LEFT: Time series ──
    const pL = 50, pR = 12, pT = 18, pB = 28;
    const gW = divX - pL - pR, gH = H - pT - pB, gX = pL, gY = oY + pT;
    ctx.save(); ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = gY + (i / 4) * gH; ctx.beginPath(); ctx.moveTo(gX, y); ctx.lineTo(gX + gW, y); ctx.stroke(); }
    for (let i = 0; i <= 6; i++) { const x = gX + (i / 6) * gW; ctx.beginPath(); ctx.moveTo(x, gY); ctx.lineTo(x, gY + gH); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.strokeStyle = "#374151"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(gX, gY); ctx.lineTo(gX, gY + gH); ctx.lineTo(gX + gW, gY + gH); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 1; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.moveTo(gX, gY + gH / 2); ctx.lineTo(gX + gW, gY + gH / 2); ctx.stroke(); ctx.setLineDash([]); ctx.restore();

    const w0 = 2 * Math.PI * p.f0, wd = 2 * Math.PI * p.fDrive, r = wd / Math.max(w0, 0.001);
    const denom = Math.sqrt((1 - r * r) ** 2 + (2 * p.zeta * r) ** 2);
    const Xp = p.A0 / Math.max(denom, 1e-6);
    const phi = Math.atan2(2 * p.zeta * r, 1 - r * r);
    const dispAmp = Math.max(Xp, p.A0, 1);
    const tw = 6, startT = elapsed - tw;

    ctx.save(); ctx.strokeStyle = "#111827"; ctx.lineWidth = 2; ctx.beginPath(); let down = false;
    for (let i = 0; i <= 400; i++) {
      const t = startT + (i / 400) * tw;
      if (t < 0) continue;
      const px = Xp * Math.cos(wd * t - phi);
      if (!isFinite(px)) continue;
      const nx = gX + (i / 400) * gW, ny = gY + gH / 2 - (px / dispAmp) * (gH / 2 - 4);
      if (!down) { ctx.moveTo(nx, ny); down = true; } else ctx.lineTo(nx, ny);
    }
    ctx.stroke(); ctx.restore();

    // Driving force trace (dashed, amber)
    ctx.save(); ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 1.5; ctx.setLineDash([3, 4]); ctx.beginPath(); down = false;
    for (let i = 0; i <= 400; i++) {
      const t = startT + (i / 400) * tw;
      if (t < 0) continue;
      const px = p.A0 * Math.cos(wd * t);
      const nx = gX + (i / 400) * gW, ny = gY + gH / 2 - (px / dispAmp) * (gH / 2 - 4);
      if (!down) { ctx.moveTo(nx, ny); down = true; } else ctx.lineTo(nx, ny);
    }
    ctx.stroke(); ctx.setLineDash([]); ctx.restore();

    // Current position dot
    const curPx = Xp * Math.cos(wd * elapsed - phi);
    if (isFinite(curPx)) {
      const curY = gY + gH / 2 - (curPx / dispAmp) * (gH / 2 - 4);
      ctx.save(); ctx.fillStyle = "#dc2626"; ctx.beginPath(); ctx.arc(gX + gW, curY, 5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }

    ctx.save(); ctx.fillStyle = "#374151"; ctx.font = "11px 'Inter',sans-serif"; ctx.textAlign = "right";
    ctx.fillText("+Xp", gX - 4, gY + 9); ctx.fillText("0", gX - 4, gY + gH / 2 + 4); ctx.fillText("-Xp", gX - 4, gY + gH - 2);
    ctx.fillStyle = "#9ca3af"; ctx.font = "10px 'Inter',sans-serif"; ctx.textAlign = "center";
    for (let i = 0; i <= 6; i++) { const t = elapsed - tw + (i / 6) * tw; if (t < 0) continue; ctx.fillText(`${t.toFixed(1)}s`, gX + (i / 6) * gW, gY + gH + 16); }
    // Legend
    ctx.fillStyle = "#374151"; ctx.font = "9px 'Inter',sans-serif"; ctx.textAlign = "left";
    ctx.fillStyle = "#111827"; ctx.fillRect(gX + 4, gY + 4, 14, 2);
    ctx.fillStyle = "#6b7280"; ctx.fillText("x(t) — displacement", gX + 22, gY + 9);
    ctx.fillStyle = "#f59e0b"; ctx.fillRect(gX + 4, gY + 16, 14, 2);
    ctx.fillStyle = "#6b7280"; ctx.fillText("F(t) — driving force (ref)", gX + 22, gY + 21);
    ctx.restore();

    // ── RIGHT: Resonance curve ──
    const rX = divX + 10, rPL = 42, rPR = 12, rPT = 18, rPB = 28;
    const rW = W - rX - rPL - rPR, rH = H - rPT - rPB, rGX = rX + rPL, rGY = oY + rPT;

    ctx.fillStyle = "#f0f9ff"; ctx.fillRect(rX, oY, W - rX, H);

    ctx.save(); ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = rGY + (i / 4) * rH; ctx.beginPath(); ctx.moveTo(rGX, y); ctx.lineTo(rGX + rW, y); ctx.stroke(); }
    for (let i = 0; i <= 6; i++) { const x = rGX + (i / 6) * rW; ctx.beginPath(); ctx.moveTo(x, rGY); ctx.lineTo(x, rGY + rH); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.strokeStyle = "#374151"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(rGX, rGY); ctx.lineTo(rGX, rGY + rH); ctx.lineTo(rGX + rW, rGY + rH); ctx.stroke(); ctx.restore();

    const rMax = 3.0;
    const dmfPeak = p.zeta > 0 ? 1 / (2 * p.zeta * Math.sqrt(1 - p.zeta * p.zeta)) : Infinity;
    const yScale = Math.min(isFinite(dmfPeak) ? dmfPeak * 1.15 : 6, 8);

    // Resonance curve for current zeta
    ctx.save(); ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 2; ctx.beginPath(); down = false;
    for (let i = 0; i <= 500; i++) {
      const rr = (i / 500) * rMax;
      const dmf = 1 / Math.sqrt((1 - rr * rr) ** 2 + (2 * p.zeta * rr) ** 2);
      if (!isFinite(dmf)) continue;
      const nx = rGX + (rr / rMax) * rW;
      const ny = rGY + rH - Math.min(dmf / yScale, 1) * rH;
      if (!down) { ctx.moveTo(nx, ny); down = true; } else ctx.lineTo(nx, ny);
    }
    ctx.stroke(); ctx.restore();

    // Current operating point
    const curR = r;
    const curDMF = 1 / Math.max(denom, 1e-6);
    const ptX = rGX + (Math.min(curR, rMax) / rMax) * rW;
    const ptY = rGY + rH - Math.min(curDMF / yScale, 1) * rH;
    ctx.save();
    // Vertical dashed guide line
    ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(ptX, rGY); ctx.lineTo(ptX, rGY + rH); ctx.stroke(); ctx.setLineDash([]);
    // Dot
    ctx.fillStyle = "#dc2626"; ctx.beginPath(); ctx.arc(ptX, Math.max(rGY + 4, Math.min(ptY, rGY + rH - 4)), 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Resonance peak marker at r=1
    const r1x = rGX + (1 / rMax) * rW;
    ctx.save(); ctx.strokeStyle = "#d1d5db"; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(r1x, rGY); ctx.lineTo(r1x, rGY + rH); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();

    // Axis labels
    ctx.save(); ctx.fillStyle = "#374151"; ctx.font = "11px 'Inter',sans-serif"; ctx.textAlign = "right";
    ctx.fillText(`${yScale.toFixed(1)}`, rGX - 4, rGY + 9);
    ctx.fillText("1", rGX - 4, rGY + rH - 2);
    ctx.fillStyle = "#9ca3af"; ctx.font = "10px 'Inter',sans-serif"; ctx.textAlign = "center";
    ["0", "0.5", "1", "1.5", "2", "2.5", "3"].forEach((l, i) => {
      ctx.fillText(l, rGX + (i / 6) * rW, rGY + rH + 16);
    });
    ctx.fillText("ωd/ω₀  (frequency ratio)", rGX + rW / 2, oY + H - 2);
    ctx.fillStyle = "#2563eb"; ctx.font = "10px 'Inter',sans-serif";
    ctx.fillText("DMF (amplitude magnification)", rGX + rW / 2, oY + pT - 4);

    // Current DMF label
    ctx.fillStyle = "#dc2626"; ctx.font = "9px 'Inter',sans-serif";
    ctx.fillText(`DMF=${curDMF.toFixed(2)}`, ptX, rGY + rH + 28 > oY + H ? rGY - 8 : rGY + rH + 28);
    ctx.restore();
  }

  function togglePlay() {
    if (isRunningRef.current) {
      isRunningRef.current = false; setIsRunning(false);
      if (startTRef.current !== null) pausedAtRef.current += (performance.now() - startTRef.current) / 1000;
      startTRef.current = null;
    } else { isRunningRef.current = true; setIsRunning(true); startTRef.current = null; }
  }

  const w0 = 2 * Math.PI * params.f0;
  const wd = 2 * Math.PI * params.fDrive;
  const r = wd / Math.max(w0, 0.001);
  const denom = Math.sqrt((1 - r * r) ** 2 + (2 * params.zeta * r) ** 2);
  const Xp = params.A0 / Math.max(denom, 1e-6);
  const phi = Math.atan2(2 * params.zeta * r, 1 - r * r);
  const dmf = 1 / Math.max(denom, 1e-6);

  return (
    <div className="h-full flex flex-col bg-white text-gray-900">
      <div className="border-b border-gray-200 px-4 py-2 flex items-center justify-end gap-2 shrink-0">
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
            <canvas ref={canvasRef} className="w-full h-full block"/>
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
                  <Slider label="Natural frequency (f₀)" value={params.f0} min={0.1} max={4} step={0.05} display={`${params.f0.toFixed(2)} Hz`} onChange={v => setParams(p => ({ ...p, f0: v }))}/>
                  <Slider label="Driving frequency (fd)" value={params.fDrive} min={0.05} max={6} step={0.05} display={`${params.fDrive.toFixed(2)} Hz`} onChange={v => setParams(p => ({ ...p, fDrive: v }))}/>
                  <Slider label="Damping ratio (ζ)" value={params.zeta} min={0.01} max={1.5} step={0.01} display={params.zeta.toFixed(2)} onChange={v => setParams(p => ({ ...p, zeta: v }))}/>
                  <Slider label="Forcing amplitude (A₀)" value={params.A0} min={10} max={200} step={1} display={`${params.A0} px`} onChange={v => setParams(p => ({ ...p, A0: v }))}/>
                </div>
              </section>

              <section className="border-t border-gray-200 pt-4">
                <h2 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Steady State</h2>
                <div className="space-y-2">
                  {[
                    ["f_d/f₀ (ratio)", r.toFixed(3)],
                    ["DMF", dmf.toFixed(3)],
                    ["Amplitude Xp", `${Xp.toFixed(1)} px`],
                    ["Phase angle φ", `${((phi * 180) / Math.PI).toFixed(1)}°`],
                  ].map(([l, v]) => (
                    <div key={l} className="flex justify-between gap-2">
                      <span className="text-xs text-gray-500">{l}</span>
                      <span className="text-xs font-mono text-gray-900 text-right shrink-0">{v}</span>
                    </div>
                  ))}
                </div>
                {Math.abs(r - 1) < 0.05 && params.zeta < 0.3 && (
                  <div className="mt-2 px-2 py-1.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">⚡ Near resonance — max amplitude!</div>
                )}
              </section>

              <section className="border-t border-gray-200 pt-4">
                <h2 className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Graph Guide</h2>
                <div className="space-y-1.5 text-[10px] text-gray-500 leading-relaxed">
                  <div className="flex items-center gap-2"><div className="w-5 h-0.5 bg-gray-900"/><span>Displacement x(t)</span></div>
                  <div className="flex items-center gap-2"><div className="w-5 h-0.5 bg-amber-400" style={{ borderTop: "1px dashed #f59e0b", background: "none" }}/><span className="w-5 shrink-0" style={{ borderTop: "2px dashed #f59e0b", display: "inline-block" }}/><span>Driving force reference</span></div>
                  <div className="flex items-center gap-2"><div className="w-5 h-0.5 bg-blue-600"/><span>Resonance curve (right plot)</span></div>
                  <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-full bg-red-600 shrink-0"/><span>Current operating point</span></div>
                </div>
                <p className="text-[10px] text-gray-400 mt-2 leading-relaxed">
                  DMF peaks near ωd/ω₀=1 (resonance). Lower damping ζ → sharper, taller peak. The phase shifts 90° at resonance and 180° above it.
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
