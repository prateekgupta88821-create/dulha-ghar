import { Component } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage:
        error?.message || 'An unexpected rendering error occurred.',
    }
  }

  componentDidCatch(error, info) {
    console.error('Application render error:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#FAF8F2] px-4 py-12 text-[#242424]">
          <div className="w-full max-w-md rounded-3xl border border-[#D4AF37]/40 bg-white p-6 text-center shadow-sm sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-semibold text-[#11121B]">
              Unable to Display Page
            </h1>
            <p className="mt-2 text-sm text-[#777777]">
              {this.state.errorMessage}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reload Page
              </button>
              <a
                href="/"
                className="inline-flex items-center rounded-full border border-[#11121B]/20 bg-white px-5 py-2.5 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2]"
              >
                Return Home
              </a>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
