import * as React from 'react'
import { cn } from '@/utils/cn'

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'success' | 'warning' | 'info' | 'destructive' | 'neutral' | 'outline'
  size?: 'sm' | 'md'
}

export const Badge: React.FC<BadgeProps> = ({
  className,
  variant = 'default',
  size = 'md',
  children,
  ...props
}) => {
  const variantStyles = {
    default: 'bg-cyan-950/70 text-cyan-400 border border-cyan-800/60',
    success: 'bg-emerald-950/70 text-emerald-400 border border-emerald-800/60 light:bg-emerald-100 light:text-emerald-800 light:border-emerald-300',
    warning: 'bg-amber-950/70 text-amber-400 border border-amber-800/60 light:bg-amber-100 light:text-amber-800 light:border-amber-300',
    info: 'bg-blue-950/70 text-blue-400 border border-blue-800/60 light:bg-blue-100 light:text-blue-800 light:border-blue-300',
    destructive: 'bg-rose-950/70 text-rose-400 border border-rose-800/60 light:bg-rose-100 light:text-rose-800 light:border-rose-300',
    neutral: 'bg-slate-800/80 text-slate-300 border border-slate-700/60 light:bg-slate-200 light:text-slate-700 light:border-slate-300',
    outline: 'border border-slate-700 text-slate-300 light:border-slate-300 light:text-slate-700',
  }

  const sizeStyles = {
    sm: 'text-[11px] px-1.5 py-0.5 rounded',
    md: 'text-xs px-2.5 py-0.5 rounded-md',
  }

  return (
    <span
      className={cn(
        'inline-flex items-center font-medium select-none tracking-tight',
        variantStyles[variant],
        sizeStyles[size],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  )
}
