import React, { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertOctagon, RotateCcw } from 'lucide-react'
import { Button } from './Button'

interface Props {
  children: ReactNode
  fallbackTitle?: string
}

interface State {
  hasError: boolean
  error: Error | null
  errorInfo: ErrorInfo | null
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo)
    this.setState({ errorInfo })
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, error: null, errorInfo: null })
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-[300px] flex items-center justify-center p-6 w-full">
          <div className="max-w-md w-full rounded-2xl bg-slate-900 border border-rose-900/40 p-6 text-center space-y-4 shadow-xl light:bg-white light:border-rose-200">
            <div className="mx-auto w-12 h-12 rounded-xl bg-rose-950/60 border border-rose-800/40 flex items-center justify-center text-rose-400">
              <AlertOctagon className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-100 light:text-slate-900">
                {this.props.fallbackTitle || 'Something went wrong in this view'}
              </h3>
              <p className="text-xs text-slate-400 mt-1 light:text-slate-600">
                {this.state.error?.message || 'An unexpected rendering error occurred.'}
              </p>
            </div>
            {this.state.errorInfo && (
              <details className="text-left text-[11px] bg-slate-950/60 p-2.5 rounded-lg border border-slate-800 text-slate-400 overflow-auto max-h-32">
                <summary className="cursor-pointer font-mono text-slate-300">Stack Trace</summary>
                <pre className="mt-2 whitespace-pre-wrap">{this.state.errorInfo.componentStack}</pre>
              </details>
            )}
            <div className="pt-2 flex justify-center">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RotateCcw className="w-4 h-4" />}
                onClick={this.handleReset}
              >
                Reload Component
              </Button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
