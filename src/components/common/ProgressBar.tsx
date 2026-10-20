import * as React from 'react'
import { cn } from '@/utils/cn'

export interface ProgressBarProps {
  percent: number // 0 to 100
  size?: 'sm' | 'md' | 'lg'
  isIndeterminate?: boolean
  variant?: 'cyan' | 'emerald' | 'amber' | 'rose'
  className?: string
  showLabel?: boolean
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  percent,
  size = 'md',
  isIndeterminate = false,
  variant = 'cyan',
  className,
  showLabel = false,
}) => {
  const clampedPercent = Math.max(0, Math.min(100, Math.round(percent || 0)))

  const sizeClasses = {
    sm: 'h-1.5',
    md: 'h-2',
    lg: 'h-3',
  }

  const fillColors = {
    cyan: 'bg-cyan-500 shadow-sm shadow-cyan-500/20',
    emerald: 'bg-emerald-500 shadow-sm shadow-emerald-500/20',
    amber: 'bg-amber-500 shadow-sm shadow-amber-500/20',
    rose: 'bg-rose-500 shadow-sm shadow-rose-500/20',
  }

  return (
    <div className={cn('w-full flex flex-col gap-1', className)}>
      {showLabel && (
        <div className="flex justify-between items-center text-xs text-slate-400">
          <span>Progress</span>
          <span className="font-semibold text-slate-200">{clampedPercent}%</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={isIndeterminate ? undefined : clampedPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        className={cn(
          'w-full bg-slate-800/80 rounded-full overflow-hidden relative border border-slate-700/40 light:bg-slate-200 light:border-slate-300',
          sizeClasses[size],
        )}
      >
        {isIndeterminate ? (
          <div
            className={cn(
              'h-full w-1/3 rounded-full animate-pulse',
              fillColors[variant],
              'transition-all duration-300',
            )}
            style={{ width: '40%', transform: 'translateX(50%)' }}
          />
        ) : (
          <div
            className={cn('h-full rounded-full transition-all duration-300 ease-out', fillColors[variant])}
            style={{ width: `${clampedPercent}%` }}
          />
        )}
      </div>
    </div>
  )
}
