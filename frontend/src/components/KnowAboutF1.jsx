import React, { useState } from 'react';
import {
  BookOpen, Calendar, Flag, Disc, Trophy, Zap, Gauge, ShieldAlert,
  ChevronRight, Sparkles, Clock, Award, Layers, Cpu
} from 'lucide-react';

const SECTIONS = [
  { id: 'overview', label: '01 · What is F1?', icon: BookOpen },
  { id: 'weekend', label: '02 · Weekend Format', icon: Calendar },
  { id: 'tyres', label: '03 · Tyre Strategy', icon: Disc },
  { id: 'flags', label: '04 · Track Flags', icon: Flag },
  { id: 'points', label: '05 · Points System', icon: Trophy },
  { id: 'regs2026', label: '06 · 2026 Tech & Aero', icon: Cpu },
];

const TYRE_COMPOUNDS = [
  {
    code: 'S',
    name: 'Soft (C4 / C5 / C6)',
    ringColor: 'border-red-500 text-red-500 shadow-[0_0_15px_rgba(239,68,68,0.4)]',
    badgeBg: 'bg-red-500/10 border-red-500/30 text-red-400',
    grip: 95,
    durability: 35,
    tempWindow: '90°C – 115°C',
    summary: 'Maximum peak grip and fastest single-lap pace. Degrades rapidly due to thermal wear; ideal for Qualifying and short final stints.',
  },
  {
    code: 'M',
    name: 'Medium (C2 / C3 / C4)',
    ringColor: 'border-yellow-400 text-yellow-400 shadow-[0_0_15px_rgba(250,204,21,0.4)]',
    badgeBg: 'bg-yellow-400/10 border-yellow-400/30 text-yellow-300',
    grip: 75,
    durability: 68,
    tempWindow: '85°C – 110°C',
    summary: 'The balanced workhorse of race strategy. Offers strong pace with manageable degradation, often used to launch races or extend middle stints.',
  },
  {
    code: 'H',
    name: 'Hard (C1 / C2 / C3)',
    ringColor: 'border-slate-100 text-slate-100 shadow-[0_0_15px_rgba(248,250,252,0.3)]',
    badgeBg: 'bg-slate-100/10 border-slate-300/30 text-slate-200',
    grip: 55,
    durability: 95,
    tempWindow: '80°C – 105°C',
    summary: 'Built for longevity and high-energy circuits. Takes longer to warm up, but enables 1-stop strategies and consistent late-race pace.',
  },
  {
    code: 'I',
    name: 'Intermediate',
    ringColor: 'border-emerald-500 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.4)]',
    badgeBg: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400',
    grip: 80,
    durability: 60,
    tempWindow: 'Damp / Light Rain',
    summary: 'Grooved tread dispersing up to 30 liters of water per second at 300 km/h. Used on damp tracks or drying surfaces without standing puddles.',
  },
  {
    code: 'W',
    name: 'Full Wet',
    ringColor: 'border-blue-500 text-blue-400 shadow-[0_0_15px_rgba(59,130,246,0.4)]',
    badgeBg: 'bg-blue-500/10 border-blue-500/30 text-blue-400',
    grip: 70,
    durability: 75,
    tempWindow: 'Heavy Standing Water',
    summary: 'Deep tread blocks evacuating over 85 liters of water per second to prevent aquaplaning in torrential rain.',
  },
];

const TRACK_FLAGS = [
  {
    name: 'Green Flag',
    colorClass: 'bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.5)]',
    borderClass: 'border-emerald-500/30',
    action: 'Track Clear / Racing Resumes',
    detail: 'Signals the start of a session, the end of a caution zone, or a rolling restart after Safety Car withdrawal.',
  },
  {
    name: 'Yellow Flag',
    colorClass: 'bg-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.5)]',
    borderClass: 'border-yellow-400/30',
    action: 'Hazard Ahead — Slow Down, No Overtaking',
    detail: 'Single yellow means reduce speed and stay on the racing line. Double waved yellows mean be prepared to stop immediately.',
  },
  {
    name: 'Safety Car / VSC',
    colorClass: 'bg-orange-500 shadow-[0_0_12px_rgba(249,115,22,0.5)]',
    borderClass: 'border-orange-500/30',
    action: 'Field Neutralized — Hold Delta / Follow SC',
    detail: 'VSC enforces a strict minimum sector time delta. Physical Safety Car bunches the pack behind the Aston Martin / Mercedes lead car.',
  },
  {
    name: 'Red Flag',
    colorClass: 'bg-red-600 shadow-[0_0_12px_rgba(220,38,38,0.6)]',
    borderClass: 'border-red-500/30',
    action: 'Session Suspended — Return to Pit Lane',
    detail: 'Triggered by major incidents, barrier damage, or extreme weather. Cars line up in the fast lane while repairs take place.',
  },
  {
    name: 'Blue Flag',
    colorClass: 'bg-blue-500 shadow-[0_0_12px_rgba(59,130,246,0.5)]',
    borderClass: 'border-blue-500/30',
    action: 'Faster Car Lapping — Yield Within 3 Flags',
    detail: 'Shown to backmarkers being lapped. Ignoring three consecutive blue flags results in an automatic time penalty.',
  },
  {
    name: 'Black & White Flag',
    colorClass: 'bg-gradient-to-r from-slate-100 to-slate-800 border border-slate-500',
    borderClass: 'border-slate-500/40',
    action: 'Unsportsmanlike Conduct Warning',
    detail: 'The "yellow card" of F1—issued once for track limits violations, weaving in braking zones, or forcing a rival off track.',
  },
];

const POINTS_TABLE = [
  { pos: 'P1', pts: 25, sprint: 8, highlight: 'text-amber-400 bg-amber-500/10 border-amber-500/30' },
  { pos: 'P2', pts: 18, sprint: 7, highlight: 'text-slate-200 bg-slate-400/10 border-slate-400/30' },
  { pos: 'P3', pts: 15, sprint: 6, highlight: 'text-orange-400 bg-orange-500/10 border-orange-500/30' },
  { pos: 'P4', pts: 12, sprint: 5, highlight: 'text-slate-300 bg-slate-800/60 border-slate-700/60' },
  { pos: 'P5', pts: 10, sprint: 4, highlight: 'text-slate-300 bg-slate-800/60 border-slate-700/60' },
  { pos: 'P6', pts: 8, sprint: 3, highlight: 'text-slate-300 bg-slate-800/60 border-slate-700/60' },
  { pos: 'P7', pts: 6, sprint: 2, highlight: 'text-slate-300 bg-slate-800/60 border-slate-700/60' },
  { pos: 'P8', pts: 4, sprint: 1, highlight: 'text-slate-300 bg-slate-800/60 border-slate-700/60' },
  { pos: 'P9', pts: 2, sprint: 0, highlight: 'text-slate-400 bg-slate-900/60 border-slate-800' },
  { pos: 'P10', pts: 1, sprint: 0, highlight: 'text-slate-400 bg-slate-900/60 border-slate-800' },
];

export default function KnowAboutF1({ onNavigateTab }) {
  const [activeSection, setActiveSection] = useState('overview');
  const [weekendMode, setWeekendMode] = useState('standard'); // 'standard' | 'sprint'
  const [selectedTyre, setSelectedTyre] = useState(TYRE_COMPOUNDS[0]);

  return (
    <div className="space-y-6 text-slate-100 font-sans pb-10">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-linear-to-br from-[#131728] via-[#0d101d] to-slate-950 border border-slate-800/90 p-6 md:p-8 shadow-2xl">
        <div className="absolute -right-16 -top-16 w-64 h-64 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-12 bottom-0 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/30 text-red-400 text-[11px] font-mono font-bold uppercase tracking-widest mb-3">
              <Sparkles size={12} /> Formula 1 Academy & Telemetry Guide
            </div>
            <h2 className="text-2xl md:text-3xl font-black tracking-tight text-white">
              Master the Rules, Strategy & Science of <span className="text-red-500">Formula 1</span>
            </h2>
            <p className="text-sm text-slate-400 mt-2 leading-relaxed">
              New to F1 or decoding live pit-wall telemetry? Explore how Grand Prix weekends unfold, why tyre compounds dictate race wins, and how 2026 Active Aerodynamics work.
            </p>
          </div>

          {/* Quick Telemetry Stat Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-3 shrink-0 font-mono">
            <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3">
              <p className="text-[10px] text-slate-500 uppercase">Top Speed</p>
              <p className="text-lg font-black text-white">350+ <span className="text-xs font-normal text-red-400">km/h</span></p>
            </div>
            <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3">
              <p className="text-[10px] text-slate-500 uppercase">Cornering Load</p>
              <p className="text-lg font-black text-white">5.5 <span className="text-xs font-normal text-blue-400">G-Force</span></p>
            </div>
            <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3">
              <p className="text-[10px] text-slate-500 uppercase">Pit Stop Record</p>
              <p className="text-lg font-black text-white">1.80 <span className="text-xs font-normal text-emerald-400">sec</span></p>
            </div>
            <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3">
              <p className="text-[10px] text-slate-500 uppercase">2026 Grid</p>
              <p className="text-lg font-black text-white">11 <span className="text-xs font-normal text-purple-400">Teams</span></p>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Chapter Navigation Bar */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {SECTIONS.map((sec) => {
          const Icon = sec.icon;
          const isActive = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              onClick={() => setActiveSection(sec.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-mono font-bold uppercase tracking-wider transition-all whitespace-nowrap ${
                isActive
                  ? 'bg-red-600 border-red-500 text-white shadow-lg shadow-red-950/50'
                  : 'bg-[#111524] border-slate-800/80 text-slate-400 hover:text-white hover:border-slate-700'
              }`}
            >
              <Icon size={14} />
              <span>{sec.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 01: WHAT IS F1? */}
      {activeSection === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 animate-fadeIn">
          <div className="bg-[#111524] border border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 mb-4">
                <Trophy size={20} />
              </div>
              <h3 className="text-base font-bold text-white mb-2">Two World Championships</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Every season crowns two champions: the <strong className="text-slate-200">Drivers’ Champion</strong> (accumulating individual race points) and the <strong className="text-slate-200">Constructors’ Champion</strong> (combining both drivers’ points for each team, determining hundreds of millions in prize money).
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono text-slate-500">
              <span>22 DRIVERS · 11 CONSTRUCTORS</span>
              <span className="text-red-400 font-bold">24 RACES</span>
            </div>
          </div>

          <div className="bg-[#111524] border border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 mb-4">
                <Layers size={20} />
              </div>
              <h3 className="text-base font-bold text-white mb-2">Bespoke Prototype Machines</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Unlike spec racing series where every car is identical, F1 teams design, manufacture, and continuously upgrade their own chassis and aerodynamics under strict FIA technical regulations and a financial cost cap.
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono text-slate-500">
              <span>CHASSIS + AERO</span>
              <span className="text-blue-400 font-bold">CUSTOM BUILT</span>
            </div>
          </div>

          <div className="bg-[#111524] border border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 mb-4">
                <Gauge size={20} />
              </div>
              <h3 className="text-base font-bold text-white mb-2">How to Read Timing Colors</h3>
              <p className="text-xs text-slate-400 leading-relaxed mb-3">
                On our Live Timing & Weekend dashboards, every lap and mini-sector is color-coded:
              </p>
              <div className="space-y-2 text-xs font-mono">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-purple-500 inline-block" />
                  <span className="text-purple-400 font-bold">PURPLE:</span>
                  <span className="text-slate-300">Fastest overall in session</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-emerald-400 inline-block" />
                  <span className="text-emerald-400 font-bold">GREEN:</span>
                  <span className="text-slate-300">Driver’s personal best</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-yellow-400 inline-block" />
                  <span className="text-yellow-400 font-bold">YELLOW:</span>
                  <span className="text-slate-300">Slower than personal best</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 02: WEEKEND FORMAT */}
      {activeSection === 'weekend' && (
        <div className="bg-[#111524] border border-slate-800/80 rounded-2xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-lg font-bold text-white">Grand Prix Weekend Structure</h3>
              <p className="text-xs text-slate-400 mt-0.5">Toggle between a Standard 3-Day Weekend and a Sprint Weekend.</p>
            </div>
            <div className="bg-slate-950 p-1 rounded-xl border border-slate-800 flex gap-1 self-start">
              <button
                onClick={() => setWeekendMode('standard')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold uppercase transition-all ${
                  weekendMode === 'standard' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Standard Weekend
              </button>
              <button
                onClick={() => setWeekendMode('sprint')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold uppercase transition-all ${
                  weekendMode === 'sprint' ? 'bg-amber-500 text-black' : 'text-slate-400 hover:text-white'
                }`}
              >
                ⚡ Sprint Weekend
              </button>
            </div>
          </div>

          {weekendMode === 'standard' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-blue-400 font-bold">Day 1 · Friday</span>
                <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                  <p className="text-xs font-bold text-white">Practice 1 (FP1) · 60 Mins</p>
                  <p className="text-[11px] text-slate-400 mt-1">Aero rakes, baseline setup, and track evolution checks.</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                  <p className="text-xs font-bold text-white">Practice 2 (FP2) · 60 Mins</p>
                  <p className="text-[11px] text-slate-400 mt-1">High-fuel race simulations and qualifying low-fuel runs.</p>
                </div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-purple-400 font-bold">Day 2 · Saturday</span>
                <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                  <p className="text-xs font-bold text-white">Practice 3 (FP3) · 60 Mins</p>
                  <p className="text-[11px] text-slate-400 mt-1">Final fine-tuning before cars enter Parc Fermé lock.</p>
                </div>
                <div className="p-3 rounded-lg bg-purple-950/30 border border-purple-500/30">
                  <p className="text-xs font-bold text-purple-300">Qualifying (Q1 → Q2 → Q3)</p>
                  <p className="text-[11px] text-slate-300 mt-1">
                    Knockout format: <strong>Q1</strong> (18m, bottom 6 eliminated) → <strong>Q2</strong> (15m, bottom 6 eliminated) → <strong>Q3</strong> (12m, top 10 shoot out for Pole Position).
                  </p>
                </div>
              </div>

              <div className="bg-slate-950/70 border border-red-500/30 rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-red-400 font-bold">Day 3 · Sunday</span>
                <div className="p-3 rounded-lg bg-red-950/20 border border-red-500/30">
                  <p className="text-xs font-bold text-red-300">The Grand Prix (~305 km)</p>
                  <p className="text-[11px] text-slate-300 mt-1">
                    Full-distance race (2-hour max racing clock). In dry conditions, every driver must use at least <strong>two different dry tyre compounds</strong>.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">Day 1 · Friday</span>
                <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                  <p className="text-xs font-bold text-white">Practice 1 (FP1) · 60 Mins</p>
                  <p className="text-[11px] text-slate-400 mt-1">Only practice session of the entire weekend.</p>
                </div>
                <div className="p-3 rounded-lg bg-amber-950/20 border border-amber-500/30">
                  <p className="text-xs font-bold text-amber-300">Sprint Qualifying (SQ1–SQ3)</p>
                  <p className="text-[11px] text-slate-300 mt-1">Shortened 12m / 10m / 8m knockout session setting Saturday’s Sprint grid.</p>
                </div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-purple-400 font-bold">Day 2 · Saturday</span>
                <div className="p-3 rounded-lg bg-amber-950/20 border border-amber-500/30">
                  <p className="text-xs font-bold text-amber-300">F1 Sprint Race (100 km)</p>
                  <p className="text-[11px] text-slate-300 mt-1">~30-minute flat-out dash with no mandatory pit stops. Top 8 score points.</p>
                </div>
                <div className="p-3 rounded-lg bg-purple-950/30 border border-purple-500/30">
                  <p className="text-xs font-bold text-purple-300">Grand Prix Qualifying</p>
                  <p className="text-[11px] text-slate-300 mt-1">Sets the starting grid for Sunday’s main Grand Prix.</p>
                </div>
              </div>

              <div className="bg-slate-950/70 border border-red-500/30 rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-red-400 font-bold">Day 3 · Sunday</span>
                <div className="p-3 rounded-lg bg-red-950/20 border border-red-500/30">
                  <p className="text-xs font-bold text-red-300">The Grand Prix (~305 km)</p>
                  <p className="text-[11px] text-slate-300 mt-1">Full-distance main event with mandatory tyre compound changes.</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 03: TYRE STRATEGY */}
      {activeSection === 'tyres' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-2.5">
            {TYRE_COMPOUNDS.map((tyre) => {
              const isSelected = selectedTyre.code === tyre.code;
              return (
                <button
                  key={tyre.code}
                  onClick={() => setSelectedTyre(tyre)}
                  className={`w-full flex items-center justify-between p-3.5 rounded-xl border text-left transition-all ${
                    isSelected
                      ? 'bg-[#151a2e] border-slate-600 shadow-lg'
                      : 'bg-[#111524] border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div className={`w-9 h-9 rounded-full border-[3px] ${tyre.ringColor} font-mono font-black text-sm flex items-center justify-center bg-slate-950`}>
                      {tyre.code}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-white">{tyre.name}</p>
                      <p className="text-[11px] text-slate-400 font-mono">{tyre.tempWindow}</p>
                    </div>
                  </div>
                  <ChevronRight size={16} className={isSelected ? 'text-white' : 'text-slate-600'} />
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 bg-[#111524] border border-slate-800/80 rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-4 mb-5">
                <div className={`w-14 h-14 rounded-full border-4 ${selectedTyre.ringColor} font-mono font-black text-xl flex items-center justify-center bg-slate-950`}>
                  {selectedTyre.code}
                </div>
                <div>
                  <span className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${selectedTyre.badgeBg}`}>
                    Pirelli Motorsport Compound
                  </span>
                  <h3 className="text-xl font-black text-white mt-1">{selectedTyre.name}</h3>
                </div>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed mb-6">{selectedTyre.summary}</p>

              {/* Grip vs Durability Meters */}
              <div className="space-y-4 font-mono">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-400">PEAK GRIP & LAP PACE</span>
                    <span className="text-white font-bold">{selectedTyre.grip}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-linear-to-r from-red-500 to-amber-400 transition-all duration-300"
                      style={{ width: `${selectedTyre.grip}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-400">STINT LONGEVITY & DURABILITY</span>
                    <span className="text-white font-bold">{selectedTyre.durability}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-linear-to-r from-blue-500 to-emerald-400 transition-all duration-300"
                      style={{ width: `${selectedTyre.durability}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-800/80 grid grid-cols-2 gap-4 text-xs">
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/70">
                <p className="font-bold text-emerald-400 font-mono uppercase text-[11px]">The Undercut</p>
                <p className="text-slate-400 text-[11px] mt-1">Pitting 1–2 laps earlier than a rival for fresh tyres to gain ~1.5s/lap and jump ahead when they pit.</p>
              </div>
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/70">
                <p className="font-bold text-blue-400 font-mono uppercase text-[11px]">The Overcut</p>
                <p className="text-slate-400 text-[11px] mt-1">Staying out longer in clean air while a rival gets stuck in traffic on cold tyres.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 04: TRACK FLAGS */}
      {activeSection === 'flags' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {TRACK_FLAGS.map((flag) => (
            <div
              key={flag.name}
              className={`bg-[#111524] border ${flag.borderClass} rounded-2xl p-5 flex flex-col justify-between`}
            >
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <div className={`w-8 h-5 rounded-sm ${flag.colorClass}`} />
                  <h4 className="text-sm font-bold text-white">{flag.name}</h4>
                </div>
                <p className="text-xs font-mono font-bold text-slate-200 mb-1.5">{flag.action}</p>
                <p className="text-xs text-slate-400 leading-relaxed">{flag.detail}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SECTION 05: POINTS SYSTEM */}
      {activeSection === 'points' && (
        <div className="bg-[#111524] border border-slate-800/80 rounded-2xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="text-lg font-bold text-white">Championship Points Allocation</h3>
              <p className="text-xs text-slate-400">Awarded to the top 10 finishers in a Grand Prix and top 8 in a Sprint.</p>
            </div>
            <span className="text-[11px] font-mono text-slate-400 bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800">
              Note: Fastest Lap bonus point was retired starting in 2025
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono">
            {POINTS_TABLE.map((row) => (
              <div
                key={row.pos}
                className={`rounded-xl border p-4 flex flex-col items-center justify-center text-center ${row.highlight}`}
              >
                <span className="text-xs font-black tracking-wider opacity-80">{row.pos}</span>
                <span className="text-2xl font-black mt-1">{row.pts} <span className="text-[10px] font-normal">PTS</span></span>
                <span className="text-[10px] text-slate-400 mt-1">
                  Sprint: {row.sprint > 0 ? `+${row.sprint}` : '—'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 06: 2026 TECH & AERO */}
      {activeSection === 'regs2026' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-[#111524] border border-slate-800/80 rounded-2xl p-6 space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-emerald-400 uppercase">
              <Zap size={14} /> 2026 Active Aerodynamics
            </div>
            <h3 className="text-lg font-bold text-white">Z-Mode & X-Mode Replace Classic DRS</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              The 2026 cars feature movable front and rear wings that dynamically adapt to track sections:
            </p>
            <div className="space-y-2 pt-2 text-xs">
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                <span className="font-mono font-bold text-blue-400">Z-MODE (Cornering):</span>{' '}
                <span className="text-slate-300">Flaps close to maximize downforce and grip through turns.</span>
              </div>
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                <span className="font-mono font-bold text-emerald-400">X-MODE (Straights):</span>{' '}
                <span className="text-slate-300">Flaps flatten on designated straights to slash aerodynamic drag and boost top speed.</span>
              </div>
            </div>
          </div>

          <div className="bg-[#111524] border border-slate-800/80 rounded-2xl p-6 space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-purple-400 uppercase">
              <Cpu size={14} /> 2026 Next-Gen Power Units
            </div>
            <h3 className="text-lg font-bold text-white">50/50 Electric & Sustainable Fuel Split</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              The MGU-H is gone, while MGU-K electrical output jumps nearly 300% to <strong>350 kW (470 hp)</strong>, matching the 1.6L V6 turbo combustion engine running on 100% sustainable fuels.
            </p>
            <div className="bg-slate-950/80 border border-purple-500/30 rounded-xl p-3 text-xs">
              <span className="font-mono font-bold text-purple-400">MANUAL OVERRIDE MODE:</span>{' '}
              <span className="text-slate-300">When within 1 second of a car ahead, drivers unlock extra electrical deployment up to 337 km/h for overtaking.</span>
            </div>
          </div>
        </div>
      )}

      {/* Footer CTA Bar */}
      {onNavigateTab && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            Ready to inspect real telemetry traces, mini-sectors, and speed deltas?
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => onNavigateTab('weekend')}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono font-bold uppercase text-white transition-colors"
            >
              Explore Weekend Telemetry →
            </button>
            <button
              onClick={() => onNavigateTab('live')}
              className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-mono font-bold uppercase text-white transition-colors"
            >
              Go to Live Timing →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}