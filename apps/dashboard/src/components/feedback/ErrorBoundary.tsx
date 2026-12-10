import React from 'react';

interface ErrorBoundaryProps {
  title?: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[MagicArchive ErrorBoundary]', this.props.title ?? 'Componente', error, info.componentStack);
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <section className="entry" role="alert" aria-label={this.props.title ?? 'Erro de renderização'}>
          <div className="entry-head">
            <strong>{this.props.title ? `Falha ao renderizar: ${this.props.title}` : 'Falha ao renderizar seção'}</strong>
            <button type="button" onClick={() => this.setState({ error: null })}>
              Tentar novamente
            </button>
          </div>
          <p className="meta">
            Este painel encontrou um erro inesperado e foi isolado para preservar o restante do dashboard.
          </p>
          <p className="meta">
            <code>{this.state.error.message || String(this.state.error)}</code>
          </p>
        </section>
      );
    }
    return this.props.children;
  }
}
