import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Sparkles,
} from 'lucide-react';
import {
  formatEventDateLine,
  getEventFallbackGradient,
  normalizeCategoryLabel,
  resolveApiAssetUrl,
} from '@/lib/format';
import type { EventSummary } from '@/types/api';

interface FeaturedCarouselProps {
  events: EventSummary[];
  loading: boolean;
}

const AUTOPLAY_MS = 6000;
const arrowClass =
  'pointer-events-auto flex size-11 cursor-pointer items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-sm transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]';

export function FeaturedCarousel({ events, loading }: FeaturedCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const count = events.length;

  useEffect(() => {
    if (activeIndex >= count && count > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, count]);

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev + 1) % count);
  }, [count]);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev - 1 + count) % count);
  }, [count]);

  useEffect(() => {
    if (paused || count <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(goNext, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [paused, count, goNext]);

  function handleTouchStart(e: TouchEvent) {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(e: TouchEvent) {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    if (Math.abs(delta) > 45) {
      if (delta < 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
  }

  if (loading) {
    return (
      <section aria-label="Eventos em destaque" className="pt-3 md:pt-6">
        <div className="skeleton h-[264px] w-full rounded-2xl border border-[var(--border-subtle)] sm:h-[300px] md:h-[380px] md:rounded-3xl" />
      </section>
    );
  }

  if (count === 0) {
    return (
      <section aria-label="Boas-vindas" className="pt-3 md:pt-6">
        <div className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-8 sm:px-8 sm:py-12 md:rounded-3xl md:px-10 md:py-14">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(ellipse at 90% 20%, var(--accent-soft), transparent 55%)',
            }}
          />
          <div className="relative z-10 max-w-2xl space-y-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-[10px] font-semibold tracking-wider text-[var(--accent-ink)] uppercase md:px-3.5 md:text-[11px]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Em breve novos eventos
            </span>
            <h1 className="font-display text-2xl leading-[1.08] font-bold tracking-tight sm:text-3xl md:text-4xl">
              As melhores noites e experiências, com sua mesa garantida.
            </h1>
            <p className="max-w-xl text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
              Assim que novos eventos forem publicados, os destaques aparecerão aqui com seleção interativa de mesas em tempo real.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <a
                href="#eventos"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--cta-bg)] px-5 py-2.5 text-xs font-semibold text-[var(--cta-text)] transition-colors hover:bg-[var(--cta-hover)] md:text-sm"
              >
                Explorar catálogo
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const visibleIndex = activeIndex < count ? activeIndex : 0;
  const current = events[visibleIndex];
  const categoryLabel = normalizeCategoryLabel(current.category);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Próximos eventos em destaque"
      className="pt-3 md:pt-6"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="group relative grid overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] md:min-h-[360px] md:grid-cols-2 md:rounded-3xl xl:min-h-[390px]">
        <div className="relative h-32 overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] sm:h-40 md:col-start-2 md:row-start-1 md:h-full md:border-b-0 md:border-l">
          {events.map((item, idx) => {
            const imgUrl = resolveApiAssetUrl(item.bannerImageUrl || item.coverImageUrl);
            return (
              <div
                key={item.id}
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out ${
                  idx === visibleIndex ? 'opacity-100' : 'opacity-0'
                }`}
                style={{ background: getEventFallbackGradient(item.id || item.slug) }}
              >
                {imgUrl && (
                  <img
                    src={imgUrl}
                    alt=""
                    className="h-full w-full object-cover object-center transition-transform duration-[6500ms] ease-out group-hover:scale-[1.03]"
                  />
                )}
              </div>
            );
          })}

          {count > 1 && (
            <div className="pointer-events-none absolute inset-x-2.5 top-1/2 z-20 flex -translate-y-1/2 justify-between gap-2 md:inset-x-auto md:top-auto md:right-5 md:bottom-5 md:translate-y-0">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Evento anterior"
                className={arrowClass}
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Próximo evento"
                className={arrowClass}
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <Link
          to={`/eventos/${current.slug}`}
          aria-label={`Ver mesas disponíveis de ${current.title}`}
          className="absolute inset-0 z-10 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--accent)] md:hidden"
        />

        <div className="flex min-w-0 flex-col justify-center gap-3 p-4 md:col-start-1 md:row-start-1 md:gap-5 md:p-8 xl:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-semibold tracking-wider text-[var(--accent-ink)] uppercase md:px-3 md:text-[11px]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              Em destaque
            </span>
            {categoryLabel && (
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] md:px-3 md:text-[11px]">
                {categoryLabel}
              </span>
            )}
          </div>

          <div className="min-w-0 space-y-1.5 md:space-y-2.5">
            <h1 className="font-display line-clamp-2 text-xl leading-[1.1] font-bold tracking-tight sm:text-2xl md:text-4xl">
              {current.title}
            </h1>
            <div className="space-y-1 text-xs font-medium text-[var(--text-secondary)] md:space-y-1.5 md:text-sm">
              <p className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--accent)] md:h-4 md:w-4" aria-hidden="true" />
                <span>{formatEventDateLine(current.startsAt, current.endsAt)}</span>
              </p>
              <p className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--accent)] md:h-4 md:w-4" aria-hidden="true" />
                <span className="truncate">
                  {current.venue}
                  {current.city ? ` · ${current.city}` : ''}
                </span>
              </p>
            </div>
          </div>

          {/* Visible CTA on BOTH mobile and desktop */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5 md:justify-start">
            <span
              aria-hidden="true"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[var(--cta-bg)] px-4 py-2 text-xs font-semibold text-[var(--cta-text)] md:hidden"
            >
              Ver mesas disponíveis
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>

            <Link
              to={`/eventos/${current.slug}`}
              className="hidden min-h-11 items-center gap-2 rounded-full bg-[var(--cta-bg)] px-5 py-2.5 text-sm font-semibold text-[var(--cta-text)] transition-colors hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] md:inline-flex"
            >
              Ver mesas disponíveis
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <a
              href="#eventos"
              className="hidden min-h-11 items-center rounded-full border border-[var(--border-strong)] px-4 py-2.5 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] md:inline-flex"
            >
              Todos os eventos
            </a>
          </div>
        </div>
      </div>

      {count > 1 && (
        <div
          className="mt-1 flex items-center justify-center gap-1"
          role="tablist"
          aria-label="Selecionar destaque"
        >
          {events.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={idx === visibleIndex}
              aria-label={`Ir para ${item.title}`}
              onClick={() => setActiveIndex(idx)}
              className="group grid size-11 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--text-primary)]"
            >
              <span
                className={`h-1.5 rounded-full transition-all ${
                  idx === visibleIndex
                    ? 'w-7 bg-[var(--accent)]'
                    : 'w-1.5 bg-[var(--text-muted)] group-hover:bg-[var(--text-primary)]'
                }`}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
