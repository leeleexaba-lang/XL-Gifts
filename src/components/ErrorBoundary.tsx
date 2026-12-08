import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F7F8] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E5E7EB] p-8">
            <p className="text-xs tracking-widest text-[#5E7866] mb-3 font-medium">
              XL MEDIA STORE
            </p>
            <h1 className="font-display text-2xl font-semibold text-[#17233C] mb-3">
              Something went wrong displaying this view.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              Please refresh the page to continue. If this occurred during an administrator
              database operation, verify your account permissions and try again.
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="px-5 py-2.5 bg-[#17233C] text-white text-sm font-medium hover:bg-[#10192C] transition-colors cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
