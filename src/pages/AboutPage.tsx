import * as React from 'react'
import {
  HardDriveDownload,
  ShieldCheck,
  Cpu,
  Layers,
  Code2,
  Radio,
} from 'lucide-react'
import { Badge } from '@/components/common/Badge'
import { services } from '@/services/service-container'

export const AboutPage: React.FC = () => {
  return (
    <div className="space-y-6 max-w-4xl">
      {/* Brand Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-6 rounded-2xl bg-slate-900/60 border border-slate-800 backdrop-blur-sm light:bg-white light:border-slate-200">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-cyan-950/40 shrink-0">
          <HardDriveDownload className="w-7 h-7" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-lg font-bold text-slate-100 light:text-slate-900">
              MediaFlow Download Manager
            </h2>
            <Badge variant="default" size="sm">
              v1.0.0-phase1
            </Badge>
          </div>
          <p className="text-xs text-slate-400 light:text-slate-600">
            Professional cross-platform desktop and mobile media download workstation.
          </p>
        </div>

        {/* Runtime bridge status */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/60 border border-slate-800 text-xs font-mono text-slate-300 light:bg-slate-100 light:border-slate-300 light:text-slate-700">
          <Radio
            className={`w-3.5 h-3.5 ${services.fsService.isNative ? 'text-emerald-400 animate-pulse' : 'text-cyan-400'}`}
          />
          <span>{services.fsService.isNative ? 'Tauri 2 Native' : 'Web Preview Runtime'}</span>
        </div>
      </div>

      {/* Architecture Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-2 light:bg-white light:border-slate-200">
          <div className="flex items-center gap-2 text-cyan-400">
            <Layers className="w-4 h-4" />
            <h3 className="text-sm font-semibold text-slate-200 light:text-slate-800">
              Adapter-Based Extraction
            </h3>
          </div>
          <p className="text-xs text-slate-400 light:text-slate-600 leading-relaxed">
            Pluggable <code className="text-cyan-300 font-mono">SourceAdapter</code> architecture.
            The UI is decoupled from transport and extraction engines. Providers register with the
            registry to analyze single videos and multi-item playlists.
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-2 light:bg-white light:border-slate-200">
          <div className="flex items-center gap-2 text-indigo-400">
            <Cpu className="w-4 h-4" />
            <h3 className="text-sm font-semibold text-slate-200 light:text-slate-800">
              Concurrent Download Engine
            </h3>
          </div>
          <p className="text-xs text-slate-400 light:text-slate-600 leading-relaxed">
            Managed concurrency pool enforcing simultaneous download caps, live speed calculation,
            weighted byte percentages vs count-based progress, and state-machine transitions.
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-2 light:bg-white light:border-slate-200">
          <div className="flex items-center gap-2 text-emerald-400">
            <Code2 className="w-4 h-4" />
            <h3 className="text-sm font-semibold text-slate-200 light:text-slate-800">
              Type-Safe Architecture
            </h3>
          </div>
          <p className="text-xs text-slate-400 light:text-slate-600 leading-relaxed">
            Strict TypeScript with zero <code className="text-amber-300 font-mono">any</code>. Zod
            schemas validate user settings, URLs, and incoming metadata against unexpected structures.
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-2 light:bg-white light:border-slate-200">
          <div className="flex items-center gap-2 text-amber-400">
            <ShieldCheck className="w-4 h-4" />
            <h3 className="text-sm font-semibold text-slate-200 light:text-slate-800">
              Security & Sanitization
            </h3>
          </div>
          <p className="text-xs text-slate-400 light:text-slate-600 leading-relaxed">
            Never executes shell commands assembled from raw user input. Filenames and paths are
            strictly sanitized to protect local filesystems from path traversal and injection.
          </p>
        </div>
      </div>

      {/* Compliance & Policy Statement */}
      <div className="p-5 rounded-2xl bg-slate-900/30 border border-slate-800 text-xs space-y-2 text-slate-400 light:bg-slate-50 light:border-slate-200 light:text-slate-600">
        <h4 className="font-semibold text-slate-300 light:text-slate-700">
          Compliance & Intended Usage
        </h4>
        <p>
          This application is designed for downloading public, user-authorized media and creative
          commons content. It does not implement scraping, authentication bypass, DRM circumvention,
          or unauthorized content retrieval.
        </p>
      </div>

      {/* Tech Stack Summary */}
      <div className="p-5 rounded-2xl bg-slate-900/30 border border-slate-800 text-xs space-y-3 light:bg-white light:border-slate-200">
        <h4 className="font-semibold text-slate-300 light:text-slate-700">Technology Stack</h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
          <div className="p-2 rounded-lg bg-slate-950/40 border border-slate-800 light:bg-slate-100 light:border-slate-300">
            React 19 + TypeScript
          </div>
          <div className="p-2 rounded-lg bg-slate-950/40 border border-slate-800 light:bg-slate-100 light:border-slate-300">
            Vite 8 + Tailwind v4
          </div>
          <div className="p-2 rounded-lg bg-slate-950/40 border border-slate-800 light:bg-slate-100 light:border-slate-300">
            Zustand + Zod
          </div>
          <div className="p-2 rounded-lg bg-slate-950/40 border border-slate-800 light:bg-slate-100 light:border-slate-300">
            Vitest + RTL
          </div>
        </div>
      </div>
    </div>
  )
}
