import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, MessageCircle, X } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { useAuth } from '@/contexts/AuthContext';
import { useBottomObstructionOffset } from '@/hooks/useBottomObstructionOffset';
import { resolveSupportLink } from '@/lib/format';

export function MainLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [bannerDismissed, setBannerDismissed] = useState(false);
  useBottomObstructionOffset();
  const support = resolveSupportLink();

  const showVerifyBanner =
    Boolean(user && !user.emailVerifiedAt) && !bannerDismissed;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Header />

      {showVerifyBanner && user && (
        <div className="border-b border-[var(--warning)]/25 bg-[var(--warning)]/10">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 text-xs sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-2 text-[var(--text-primary)]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
              <span>
                Seu e-mail ainda não foi verificado. Confirme sua conta para poder reservar mesas.
              </span>
              <Link
                to={`/verificar-email?email=${encodeURIComponent(user.email)}`}
                className="ml-1 font-semibold text-[var(--warning)] underline underline-offset-4 hover:opacity-80"
              >
                Verificar agora
              </Link>
            </div>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Fechar aviso"
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">{children}</main>

      <footer className="mt-20 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 pb-[var(--external-bottom-offset,0px)]">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="space-y-2">
            <BrandLogo />
            <p className="max-w-sm text-xs text-[var(--text-muted)]">
              Descubra eventos selecionados e garanta sua mesa em tempo real com transparência de valores, checkout rápido e ingresso digital.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)] sm:gap-5">
            <Link to="/" className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--text-primary)]">
              Eventos
            </Link>
            <Link
              to="/minhas-reservas"
              className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--text-primary)]"
            >
              Minhas Reservas
            </Link>
            <Link to="/login" className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--text-primary)]">
              Área do Usuário
            </Link>
            <Link
              to="/cadastro"
              className="inline-flex min-h-11 items-center transition-colors hover:text-[var(--text-primary)]"
            >
              Cadastrar
            </Link>
            <a
              href={support.href}
              target={support.external ? '_blank' : undefined}
              rel={support.external ? 'noopener noreferrer' : undefined}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--status-available-border)]/40 bg-[var(--status-available-bg)] px-3.5 py-2 font-semibold text-[var(--status-available-fg)] transition-colors hover:bg-[var(--status-available-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Suporte WhatsApp
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
