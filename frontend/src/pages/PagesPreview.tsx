import { ArrowLeft, MapPin, Users } from 'lucide-react';
import { HashRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { EventCard } from '@/components/home/EventCard';
import { BrandLogo } from '@/components/ui/BrandLogo';
import type { EventSummary } from '@/types/api';

const event = {
  id: 'noite-aurora',
  slug: 'noite-aurora',
  title: 'Noite Aurora',
  venue: 'Galpão Aurora',
  city: null,
  category: null,
  currency: 'BRL',
  startsAt: '2027-01-23T20:00:00-03:00',
  endsAt: '2027-01-24T02:00:00-03:00',
  displayMode: 'LIST',
  coverImageUrl: null,
  bannerImageUrl: null,
} satisfies EventSummary;

const sectors = [
  {
    name: 'Pista',
    tables: [
      { label: 'P01', capacity: 4 },
      { label: 'P02', capacity: 4 },
      { label: 'P03', capacity: 6 },
    ],
  },
  {
    name: 'Terraço',
    tables: [
      { label: 'T01', capacity: 6 },
      { label: 'T02', capacity: 8 },
    ],
  },
];

function PreviewCatalog() {
  return (
    <>
      <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">
        Catálogo de eventos
      </h1>
      <p className="mt-2 text-[var(--text-secondary)]">
        Explore um evento fictício e conheça os setores e as mesas.
      </p>
      <div className="mt-6 max-w-sm">
        <EventCard event={event} actionLabel="Ver setores e mesas" />
      </div>
    </>
  );
}

function PreviewEvent() {
  return (
    <>
      <Link
        to="/"
        className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Voltar ao catálogo
      </Link>
      <h1 className="font-display mt-4 text-3xl font-bold tracking-tight md:text-4xl">
        {event.title}
      </h1>
      <p className="mt-2 flex items-center gap-2 text-[var(--text-secondary)]">
        <MapPin aria-hidden="true" className="h-4 w-4 text-[var(--accent)]" />
        {event.venue}
      </p>
      <h2 className="font-display mt-8 text-xl font-bold">Setores e mesas</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {sectors.map(({ name, tables }) => (
          <section key={name} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4">
            <h3 className="font-display text-lg font-bold">{name}</h3>
            <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
              {tables.map(({ label, capacity }) => (
                <li key={label} className="flex flex-wrap items-center justify-between gap-1 py-3 text-sm">
                  <span className="font-semibold">Mesa {label}</span>
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <Users aria-hidden="true" className="h-4 w-4" />
                    {capacity} pessoas
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

export function PagesPreview() {
  return (
    <HashRouter>
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 sm:px-6 lg:px-8">
          <Link to="/" aria-label="Catálogo de eventos MESA" className="group inline-flex min-h-11 items-center rounded-lg">
            <BrandLogo />
          </Link>
          <p className="text-sm font-medium text-[var(--text-secondary)]">Vitrine de demonstração</p>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 text-[var(--text-primary)] sm:px-6 md:py-12 lg:px-8">
        <Routes>
          <Route path="/" element={<PreviewCatalog />} />
          <Route path={`/eventos/${event.slug}`} element={<PreviewEvent />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </HashRouter>
  );
}
