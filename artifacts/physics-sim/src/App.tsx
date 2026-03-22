import { useState } from "react";
import SimpleHarmonicOscillator from "@/components/SimpleHarmonicOscillator";
import DampedOscillator from "@/components/DampedOscillator";
import DrivenOscillator from "@/components/DrivenOscillator";
import Pendulum from "@/components/Pendulum";

type Tab = "sho" | "damped" | "driven" | "pendulum";

const TABS: { id: Tab; label: string; sub: string }[] = [
  { id: "sho", label: "Simple Harmonic", sub: "x = A·cos(ωt)" },
  { id: "damped", label: "Damped Harmonic", sub: "x = Ae⁻ᵞᵗcos(ωt)" },
  { id: "driven", label: "Driven Harmonic", sub: "F(t) = F₀cos(ωt)" },
  { id: "pendulum", label: "Pendulum", sub: "θ̈ + (g/L)sinθ = 0" },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("sho");

  return (
    <div className="h-screen flex flex-col bg-white overflow-hidden">
      <header className="border-b border-gray-200 px-5 flex items-center gap-0 shrink-0" style={{ height: 52 }}>
        <div className="flex items-center gap-2.5 pr-6 border-r border-gray-200 mr-4 h-full">
          <div className="w-7 h-7 rounded-lg bg-gray-900 flex items-center justify-center shrink-0">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path d="M1 8 C3 4, 5 4, 8 8 S13 12, 15 8" stroke="white" strokeWidth="2" strokeLinecap="round" fill="none"/>
            </svg>
          </div>
          <span className="text-sm font-semibold text-gray-900 whitespace-nowrap">Periodic Motion Simulations</span>
        </div>

        <nav className="flex h-full">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`relative h-full px-5 flex flex-col justify-center text-left transition-colors ${
                tab === t.id ? "text-gray-900" : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"
              }`}
            >
              <span className="text-sm font-medium leading-tight">{t.label}</span>
              <span className="text-[10px] text-gray-400 leading-tight font-mono">{t.sub}</span>
              {tab === t.id && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gray-900 rounded-t-full" />
              )}
            </button>
          ))}
        </nav>
      </header>

      <div className="flex-1 overflow-hidden">
        {tab === "sho" && <SimpleHarmonicOscillator />}
        {tab === "damped" && <DampedOscillator />}
        {tab === "driven" && <DrivenOscillator />}
        {tab === "pendulum" && <Pendulum />}
      </div>
    </div>
  );
}
