import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  DoorOpen,
  FileText,
  Info,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  QrCode,
  Radio,
  RefreshCw,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { CheckoutDrawer } from '@/components/checkout/CheckoutDrawer';
import { TicketModal } from '@/components/checkout/TicketModal';
import { InteractiveFloorMap } from '@/components/event/InteractiveFloorMap';
import {
  ReservationLockModal,
  type LockedReservationSummary,
} from '@/components/event/ReservationLockModal';
import { SectorTableList } from '@/components/event/SectorTableList';
import {
  SelectionBar,
  type SelectedTableEntry,
} from '@/components/event/SelectionBar';
import {
  isTableSelectable,
  type RecentTableUpdate,
  type RecentTableUpdateKind,
} from '@/components/event/tableStatus';
import { useAuth } from '@/contexts/AuthContext';
import {
  useEventTableStream,
  type TableStreamEventType,
} from '@/hooks/useEventTableStream';
import {
  ApiError,
  eventsApi,
  generateIdempotencyKey,
  getFriendlyErrorMessage,
  reservationsApi,
} from '@/lib/api';
import {
  formatEventDateLine,
  formatEventDayBadge,
  formatTimeOnly,
  getEventFallbackGradient,
  normalizeCategoryLabel,
  resolveApiAssetUrl,
  resolveSupportLink,
} from '@/lib/format';
import {
  clearSelectionSession,
  readSelectionSession,
  writeSelectionSession,
} from '@/lib/selectionSession';
import type {
  EventDetail,
  EventSector,
  EventTable,
  SseTableState,
  SseTableUpdatePayload,
} from '@/types/api';

type ActiveViewMode = 'MAP' | 'LIST';

interface LiveNoticeBanner {
  message: string;
  tone: 'info' | 'warning' | 'success';
}

const SSE_HIGHLIGHT_MS = 1600;

function chooseInitialViewMode(detail: EventDetail): ActiveViewMode {
  if (detail.displayMode === 'MAP') return 'MAP';
  if (detail.displayMode === 'LIST') return 'LIST';
  const hasPositioned = detail.sectors.some((sector) =>
    sector.tables.some((t) => t.x !== null && t.y !== null),
  );
  return detail.floorPlanImageUrl || hasPositioned ? 'MAP' : 'LIST';
}

export function EventDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();

  const [event, setEvent] = useState<EventDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ActiveViewMode>('MAP');
  const [activeSectorId, setActiveSectorId] = useState<string | null>(null);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // tableId -> guestCount
  const [selectedMap, setSelectedMap] = useState<Record<string, number>>({});
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);

  // Stable idempotency key per selected tableId until deselected or reserved
  const idempotencyKeysRef = useRef<Record<string, string>>({});
  const hydratedSlugRef = useRef<string | null>(null);

  const [submittingReservation, setSubmittingReservation] = useState(false);
  const [reservationError, setReservationError] = useState<string | null>(null);
  const [liveNotice, setLiveNotice] = useState<LiveNoticeBanner | null>(null);
  const [recentTableUpdates, setRecentTableUpdates] = useState<
    Record<string, RecentTableUpdate>
  >({});
  const [copiedLink, setCopiedLink] = useState(false);

  const tableLabelsRef = useRef<Map<string, string>>(new Map());
  const sseSeqRef = useRef(0);
  const sseTimersRef = useRef<Record<string, number>>({});
  const ownActionUntilRef = useRef<Record<string, number>>({});

  const [lockedReservations, setLockedReservations] = useState<
    LockedReservationSummary[]
  >([]);
  const [cancellingReservationId, setCancellingReservationId] = useState<
    string | null
  >(null);
  const [checkoutReservationId, setCheckoutReservationId] = useState<string | null>(
    null,
  );
  const [ticketReservationId, setTicketReservationId] = useState<string | null>(
    null,
  );
  const [paidReservationIds, setPaidReservationIds] = useState<Set<string>>(
    () => new Set(),
  );

  const checkoutEntry = useMemo(
    () =>
      checkoutReservationId
        ? lockedReservations.find(
            (item) => item.reservation.id === checkoutReservationId,
          ) ?? null
        : null,
    [checkoutReservationId, lockedReservations],
  );

  const loadEvent = useCallback(
    async (silent = false) => {
      if (!slug) return;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const { event: detail } = await eventsApi.getBySlug(slug);
        setEvent(detail);
        if (!silent) {
          setPosterFailed(false);
          setActiveSectorId(null);
          setOnlyAvailable(false);
          setFiltersOpen(false);
          setTermsError(null);

          const stored = readSelectionSession(detail.slug);
          const defaultMode = chooseInitialViewMode(detail);
          const restoredMode =
            detail.displayMode === 'BOTH' && stored?.viewMode
              ? stored.viewMode
              : defaultMode;
          setViewMode(restoredMode);

          const tableIndex = new Map<string, EventTable>();
          for (const sector of detail.sectors) {
            for (const table of sector.tables) {
              tableIndex.set(table.id, table);
            }
          }

          const nextSelected: Record<string, number> = {};
          const nextIdemKeys: Record<string, string> = {};
          const unavailableLabels: string[] = [];

          if (stored) {
            for (const [tableId, savedGuests] of Object.entries(
              stored.selectedMap,
            )) {
              const liveTable = tableIndex.get(tableId);
              if (liveTable && isTableSelectable(liveTable)) {
                nextSelected[tableId] = Math.min(
                  Math.max(1, savedGuests),
                  liveTable.capacity,
                );
                nextIdemKeys[tableId] = generateIdempotencyKey();
              } else {
                const label =
                  liveTable?.label ?? stored.tableLabels[tableId] ?? null;
                unavailableLabels.push(label ? `Mesa ${label}` : 'Uma mesa selecionada');
              }
            }
          }

          idempotencyKeysRef.current = nextIdemKeys;
          setSelectedMap(nextSelected);
          setTermsAccepted(
            Object.keys(nextSelected).length > 0
              ? Boolean(stored?.termsAccepted)
              : false,
          );
          hydratedSlugRef.current = detail.slug;

          if (unavailableLabels.length > 0) {
            const msg =
              unavailableLabels.length === 1
                ? `${unavailableLabels[0]} ficou indisponível enquanto você estava fora e foi removida da sua seleção. Confira as mesas livres antes de reservar.`
                : `Algumas mesas (${unavailableLabels.join(', ')}) ficaram indisponíveis enquanto você estava fora e foram removidas da seleção. Confira as mesas livres antes de reservar.`;
            setReservationError(msg);
            setLiveNotice({
              message: msg,
              tone: 'warning',
            });
          } else {
            setReservationError(null);
          }
        }
      } catch (err) {
        if (!silent) {
          setError(getFriendlyErrorMessage(err));
          setEvent(null);
        } else {
          setLiveNotice({
            message: getFriendlyErrorMessage(err),
            tone: 'warning',
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [slug],
  );

  useEffect(() => {
    hydratedSlugRef.current = null;
    void loadEvent(false);
  }, [loadEvent]);

  // Keep a synchronous lookup of table labels for SSE notifications & session persistence
  useEffect(() => {
    const map = new Map<string, string>();
    if (event) {
      for (const sector of event.sectors) {
        for (const table of sector.tables) {
          map.set(table.id, table.label);
        }
      }
    }
    tableLabelsRef.current = map;
  }, [event]);

  // Persist temporary selection in sessionStorage so going to /login and returning restores it
  useEffect(() => {
    if (!event || hydratedSlugRef.current !== event.slug) return;
    const labels: Record<string, string> = {};
    for (const sector of event.sectors) {
      for (const table of sector.tables) {
        if (table.id in selectedMap) {
          labels[table.id] = table.label;
        }
      }
    }
    writeSelectionSession(event.slug, {
      selectedMap,
      tableLabels: labels,
      viewMode,
      termsAccepted,
    });
  }, [event, selectedMap, viewMode, termsAccepted]);

  // Clear pending SSE highlight timers on unmount
  useEffect(() => {
    const timers = sseTimersRef.current;
    return () => {
      for (const id of Object.keys(timers)) {
        window.clearTimeout(timers[id]);
      }
    };
  }, []);

  // Close terms modal on Escape
  useEffect(() => {
    if (!termsModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setTermsModalOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [termsModalOpen]);

  const markRecentTableUpdate = useCallback(
    (tableId: string, kind: RecentTableUpdateKind) => {
      const existing = sseTimersRef.current[tableId];
      if (existing !== undefined) {
        window.clearTimeout(existing);
      }

      sseSeqRef.current += 1;
      const seq = sseSeqRef.current;
      setRecentTableUpdates((prev) => ({
        ...prev,
        [tableId]: { kind, seq },
      }));

      sseTimersRef.current[tableId] = window.setTimeout(() => {
        delete sseTimersRef.current[tableId];
        setRecentTableUpdates((prev) => {
          if (prev[tableId]?.seq !== seq) return prev;
          const next = { ...prev };
          delete next[tableId];
          return next;
        });
      }, SSE_HIGHLIGHT_MS);
    },
    [],
  );

  // Apply SSE snapshot cleanly
  const handleSseSnapshot = useCallback((snapshotTables: SseTableState[]) => {
    const stateById = new Map(snapshotTables.map((t) => [t.tableId, t]));
    const newlyUnavailableIds: string[] = [];

    setEvent((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sectors: prev.sectors.map((sector) => ({
          ...sector,
          tables: sector.tables.map((table) => {
            const incoming = stateById.get(table.id);
            if (!incoming) return table;
            if (!incoming.available || incoming.status !== 'AVAILABLE') {
              newlyUnavailableIds.push(table.id);
            }
            return {
              ...table,
              status: incoming.status,
              available: incoming.available,
              expiresAt: incoming.expiresAt,
            };
          }),
        })),
      };
    });

    if (newlyUnavailableIds.length > 0) {
      setSelectedMap((prev) => {
        let changed = false;
        const removedLabels: string[] = [];
        const next = { ...prev };
        for (const id of newlyUnavailableIds) {
          if (id in next) {
            const lbl = tableLabelsRef.current.get(id);
            if (lbl) removedLabels.push(lbl);
            delete next[id];
            delete idempotencyKeysRef.current[id];
            changed = true;
          }
        }
        if (changed) {
          const msg =
            removedLabels.length === 1
              ? `A Mesa ${removedLabels[0]} ficou indisponível agora e foi removida da sua seleção.`
              : 'Uma ou mais mesas da sua seleção ficaram indisponíveis e foram removidas.';
          setReservationError(msg);
          setLiveNotice({
            message: msg,
            tone: 'warning',
          });
        }
        return changed ? next : prev;
      });
    }
  }, []);

  // Apply single SSE event (table.locked, table.released, table.sold)
  const handleSseTableEvent = useCallback(
    (eventType: TableStreamEventType, payload: SseTableUpdatePayload) => {
      const affectedLabel = tableLabelsRef.current.get(payload.tableId) ?? '';
      const updateKind: RecentTableUpdateKind =
        eventType === 'table.released'
          ? 'released'
          : eventType === 'table.sold'
            ? 'sold'
            : 'locked';

      markRecentTableUpdate(payload.tableId, updateKind);

      setEvent((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sectors: prev.sectors.map((sector) => ({
            ...sector,
            tables: sector.tables.map((table) =>
              table.id === payload.tableId
                ? {
                    ...table,
                    status: payload.status,
                    available: payload.available,
                    expiresAt: payload.expiresAt,
                  }
                : table,
            ),
          })),
        };
      });

      const isOwnRecentAction =
        (ownActionUntilRef.current[payload.tableId] ?? 0) > Date.now();
      const tableTag = affectedLabel ? `Mesa ${affectedLabel}` : 'Uma mesa';

      if (
        eventType === 'table.locked' ||
        eventType === 'table.sold' ||
        !payload.available
      ) {
        let removedFromSelection = false;
        setSelectedMap((prev) => {
          if (!(payload.tableId in prev)) return prev;
          removedFromSelection = true;
          const next = { ...prev };
          delete next[payload.tableId];
          delete idempotencyKeysRef.current[payload.tableId];

          const actionWord =
            eventType === 'table.sold' ? 'vendida' : 'reservada';
          const msg = `${tableTag} acabou de ser ${actionWord} em tempo real e foi removida da sua seleção.`;
          setReservationError(msg);
          setLiveNotice({
            message: msg,
            tone: 'warning',
          });
          return next;
        });

        if (!removedFromSelection && !isOwnRecentAction) {
          setLiveNotice({
            message:
              eventType === 'table.sold'
                ? `${tableTag} foi vendida agora.`
                : `${tableTag} entrou em pagamento pendente.`,
            tone: 'info',
          });
        }
      } else if (eventType === 'table.released' && !isOwnRecentAction) {
        setLiveNotice({
          message: `${tableTag} foi liberada e está disponível agora.`,
          tone: 'success',
        });
      }
    },
    [markRecentTableUpdate],
  );

  const { status: streamStatus, reconnect: reconnectStream } =
    useEventTableStream({
      eventId: event?.id,
      onSnapshot: handleSseSnapshot,
      onTableEvent: handleSseTableEvent,
    });

  // Auto-dismiss live notice after 6s
  useEffect(() => {
    if (!liveNotice) return;
    const timer = window.setTimeout(() => setLiveNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [liveNotice]);

  // Derived selection items with latest live table data
  const selectedItems = useMemo<SelectedTableEntry[]>(() => {
    if (!event) return [];
    const items: SelectedTableEntry[] = [];
    for (const sector of event.sectors) {
      for (const table of sector.tables) {
        const guestCount = selectedMap[table.id];
        if (guestCount !== undefined && isTableSelectable(table)) {
          items.push({
            table,
            sector,
            guestCount: Math.min(Math.max(1, guestCount), table.capacity),
          });
        }
      }
    }
    return items;
  }, [event, selectedMap]);

  const selectedTableIds = useMemo(
    () => new Set(selectedItems.map((item) => item.table.id)),
    [selectedItems],
  );

  const handleToggleTable = useCallback(
    (table: EventTable, _sector: EventSector) => {
      if (!isTableSelectable(table)) return;
      setReservationError(null);
      setTermsError(null);
      setSelectedMap((prev) => {
        if (table.id in prev) {
          const next = { ...prev };
          delete next[table.id];
          delete idempotencyKeysRef.current[table.id];
          return next;
        }
        const maxPerOrder = event?.limitPerOrder ?? null;
        if (maxPerOrder && Object.keys(prev).length >= maxPerOrder) {
          setReservationError(
            `Este evento permite selecionar no máximo ${maxPerOrder} ${
              maxPerOrder === 1 ? 'mesa' : 'mesas'
            } por pedido.`,
          );
          return prev;
        }
        idempotencyKeysRef.current[table.id] = generateIdempotencyKey();
        return {
          ...prev,
          [table.id]: table.capacity,
        };
      });
    },
    [event?.limitPerOrder],
  );

  const handleUpdateGuests = useCallback((tableId: string, guestCount: number) => {
    setSelectedMap((prev) => {
      if (!(tableId in prev)) return prev;
      idempotencyKeysRef.current[tableId] = generateIdempotencyKey();
      return { ...prev, [tableId]: guestCount };
    });
  }, []);

  const handleRemoveTable = useCallback((tableId: string) => {
    setSelectedMap((prev) => {
      if (!(tableId in prev)) return prev;
      const next = { ...prev };
      delete next[tableId];
      delete idempotencyKeysRef.current[tableId];
      return next;
    });
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedMap({});
    setTermsAccepted(false);
    setTermsError(null);
    idempotencyKeysRef.current = {};
    if (event?.slug) {
      clearSelectionSession(event.slug);
    }
  }, [event?.slug]);

  const handleTermsChange = useCallback((accepted: boolean) => {
    setTermsAccepted(accepted);
    if (accepted) {
      setTermsError(null);
    }
  }, []);

  async function handleProceedCheckout() {
    if (!event || selectedItems.length === 0 || submittingReservation) return;

    if (!termsAccepted) {
      setTermsError(
        'Aceite os termos de uso e regras de entrada do evento para concluir o bloqueio da reserva.',
      );
      return;
    }

    setTermsError(null);
    setReservationError(null);
    setSubmittingReservation(true);

    const created: LockedReservationSummary[] = [];
    const unavailableIds: string[] = [];
    const unavailableLabels: string[] = [];
    const failures: string[] = [];

    for (const entry of selectedItems) {
      const idemKey =
        idempotencyKeysRef.current[entry.table.id] || generateIdempotencyKey();
      idempotencyKeysRef.current[entry.table.id] = idemKey;

      try {
        const { reservation } = await reservationsApi.create(
          {
            eventId: event.id,
            tableId: entry.table.id,
            guestCount: entry.guestCount,
          },
          idemKey,
        );
        created.push({
          reservation,
          tableLabel: entry.table.label,
          sectorName: entry.sector.name,
        });
      } catch (err) {
        if (err instanceof ApiError && err.code === 'TABLE_UNAVAILABLE') {
          unavailableIds.push(entry.table.id);
          unavailableLabels.push(entry.table.label);
        } else {
          failures.push(
            `Mesa ${entry.table.label}: ${getFriendlyErrorMessage(err)}`,
          );
        }
      }
    }

    if (created.length > 0) {
      const createdByTableId = new Map(
        created.map((c) => [c.reservation.tableId, c.reservation]),
      );

      for (const c of created) {
        ownActionUntilRef.current[c.reservation.tableId] = Date.now() + 4000;
      }

      setEvent((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sectors: prev.sectors.map((sector) => ({
            ...sector,
            tables: sector.tables.map((t) => {
              const res = createdByTableId.get(t.id);
              if (!res) return t;
              return {
                ...t,
                status: 'RESERVED',
                available: false,
                expiresAt: res.expiresAt,
              };
            }),
          })),
        };
      });

      setSelectedMap((prev) => {
        const next = { ...prev };
        for (const c of created) {
          delete next[c.reservation.tableId];
          delete idempotencyKeysRef.current[c.reservation.tableId];
        }
        return next;
      });

      setLockedReservations((prev) => [...prev, ...created]);
    }

    if (unavailableIds.length > 0) {
      const unavailableSet = new Set(unavailableIds);
      setSelectedMap((prev) => {
        const next = { ...prev };
        for (const id of unavailableIds) {
          delete next[id];
          delete idempotencyKeysRef.current[id];
        }
        return next;
      });
      setEvent((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sectors: prev.sectors.map((sector) => ({
            ...sector,
            tables: sector.tables.map((t) =>
              unavailableSet.has(t.id)
                ? { ...t, status: 'RESERVED', available: false }
                : t,
            ),
          })),
        };
      });
      for (const id of unavailableIds) {
        markRecentTableUpdate(id, 'locked');
      }
      void loadEvent(true);

      const conflictMessage =
        unavailableLabels.length === 1
          ? `A mesa ${unavailableLabels[0]} acabou de ser ocupada por outra pessoa e foi removida da sua seleção. Escolha outra mesa livre abaixo.`
          : `As mesas ${unavailableLabels.join(', ')} acabaram de ser ocupadas por outra pessoa e foram removidas da sua seleção. Escolha outras mesas livres abaixo.`;
      failures.unshift(conflictMessage);
    }

    if (failures.length > 0) {
      setReservationError(failures.join(' · '));
    }

    setSubmittingReservation(false);
  }

  const handleReservationPaid = useCallback(
    (reservationId: string) => {
      setPaidReservationIds((prev) => new Set(prev).add(reservationId));
      setLiveNotice({
        message: 'Pagamento confirmado! Seu ingresso digital já está disponível.',
        tone: 'success',
      });
      void loadEvent(true);
    },
    [loadEvent],
  );

  async function handleCancelLockedReservation(reservationId: string) {
    setCancellingReservationId(reservationId);
    const matching = lockedReservations.find(
      (item) => item.reservation.id === reservationId,
    );
    if (matching) {
      ownActionUntilRef.current[matching.reservation.tableId] =
        Date.now() + 4000;
    }
    try {
      await reservationsApi.cancel(reservationId);
      setLockedReservations((prev) =>
        prev.filter((item) => item.reservation.id !== reservationId),
      );
      setLiveNotice({
        message: 'Bloqueio cancelado e mesa liberada novamente.',
        tone: 'success',
      });
    } catch (err) {
      setReservationError(getFriendlyErrorMessage(err));
    } finally {
      setCancellingReservationId(null);
    }
  }

  async function handleShareLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Ignore clipboard failures in insecure contexts
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 pt-4 pb-16 sm:px-6 md:pt-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <div className="skeleton h-56 rounded-2xl md:h-72 md:rounded-3xl" />
            <div className="skeleton h-64 rounded-2xl md:rounded-3xl" />
          </div>
          <div className="space-y-4 lg:col-span-8">
            <div className="skeleton h-14 rounded-2xl" />
            <div className="skeleton h-80 rounded-2xl md:h-[520px] md:rounded-3xl" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]">
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          Evento não disponível
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          {error || 'Não encontramos este evento no catálogo publicado.'}
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--cta-bg)] px-5 py-2.5 text-xs font-semibold text-[var(--cta-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Voltar ao catálogo
          </Link>
          <button
            type="button"
            onClick={() => void loadEvent(false)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-xs font-semibold text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  const hasActiveFilters = activeSectorId !== null || onlyAvailable;
  const effectiveViewMode: ActiveViewMode =
    event.displayMode === 'MAP'
      ? 'MAP'
      : event.displayMode === 'LIST'
        ? 'LIST'
        : viewMode;

  const posterUrl = resolveApiAssetUrl(
    event.coverImageUrl || event.bannerImageUrl,
  );
  const showPosterImg = Boolean(posterUrl && !posterFailed);
  const dayBadge = formatEventDayBadge(event.startsAt);
  const categoryLabel = normalizeCategoryLabel(event.category);
  const doorsTime = formatTimeOnly(event.doorsOpenAt);
  const startTime = formatTimeOnly(event.startsAt);
  const support = resolveSupportLink(event.supportContact, event.title);

  const addressDisplay =
    event.address?.trim() ||
    `${event.venue}${event.city ? ` — ${event.city}` : ''}`;
  const openingDisplay = doorsTime
    ? `Abertura às ${doorsTime}${startTime ? ` · Início às ${startTime}` : ''}`
    : startTime
      ? `Abertura / início às ${startTime}`
      : 'Confira o horário no ingresso';
  const ageRatingDisplay =
    event.ageRating?.trim() ||
    'Documento oficial com foto obrigatório na portaria';
  const limitDisplay = event.limitPerOrder
    ? `Até ${event.limitPerOrder} ${
        event.limitPerOrder === 1 ? 'mesa' : 'mesas'
      } por pedido`
    : 'Conforme disponibilidade e capacidade da mesa';

  return (
    <div
      className={`mx-auto max-w-7xl px-4 pt-4 sm:px-6 md:pt-6 lg:px-8 ${
        selectedItems.length > 0
          ? 'pb-[calc(14rem+var(--external-bottom-offset,0px))] sm:pb-[calc(11rem+var(--external-bottom-offset,0px))]'
          : 'pb-[calc(4rem+var(--external-bottom-offset,0px))]'
      }`}
    >
      {/* Floating Live SSE Toast (fixed overlay — zero layout shift) */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed top-[68px] left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 md:top-20 md:right-6 md:left-auto md:w-auto md:translate-x-0"
      >
        {liveNotice && (
          <div
            className={`animate-fade-in pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border py-1.5 pr-1.5 pl-3.5 text-xs font-semibold shadow-[var(--shadow-elevated)] ${
              liveNotice.tone === 'success'
                ? 'border-[var(--status-available-border)]/45 bg-[var(--status-available-bg)] text-[var(--status-available-fg)]'
                : liveNotice.tone === 'warning'
                  ? 'border-[var(--status-pending-border)]/50 bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{liveNotice.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setLiveNotice(null)}
              aria-label="Dispensar aviso"
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* IngressoFly-inspired 2-column Desktop Grid: Poster & Practical Info alongside Table Selection */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-start lg:gap-7">
        {/* Left Column: Event Poster + Complete Practical Info + Support */}
        <aside
          aria-label="Informações do evento"
          className="space-y-4 lg:sticky lg:top-24 lg:col-span-4"
        >
          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs md:rounded-3xl">
            {/* Event Poster / Banner */}
            <div
              className="relative aspect-[16/9] w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] lg:aspect-[4/3]"
              style={{
                background: getEventFallbackGradient(event.id || event.slug),
              }}
            >
              {showPosterImg ? (
                <img
                  src={posterUrl!}
                  alt={`Cartaz do evento ${event.title}`}
                  onError={() => setPosterFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  className={`flex h-full w-full flex-col justify-between p-4 sm:p-5 ${
                    categoryLabel ? 'pb-12 sm:pb-12' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-center leading-none shadow-xs">
                      <span className="text-[9px] font-semibold tracking-wider text-[var(--accent-ink)] uppercase">
                        {dayBadge.month}
                      </span>
                      <span className="font-display mt-0.5 text-lg font-bold text-[var(--text-primary)]">
                        {dayBadge.day}
                      </span>
                      <span className="mt-0.5 text-[9px] font-medium text-[var(--text-secondary)]">
                        {dayBadge.weekday}
                      </span>
                    </span>
                  </div>
                  <p
                    aria-hidden="true"
                    className="font-display line-clamp-2 text-xl font-bold tracking-tight text-[var(--text-primary)]/80"
                  >
                    {event.title}
                  </p>
                </div>
              )}

              {categoryLabel && (
                <span className="absolute bottom-3 left-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-1 text-[11px] font-semibold text-[var(--text-primary)] shadow-xs backdrop-blur-sm">
                  {categoryLabel}
                </span>
              )}

              <button
                type="button"
                onClick={handleShareLink}
                aria-label={copiedLink ? 'Link copiado' : 'Compartilhar evento'}
                title={copiedLink ? 'Link copiado' : 'Compartilhar evento'}
                className="absolute top-3 right-3 grid size-11 cursor-pointer place-items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-primary)] shadow-xs backdrop-blur-sm transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
              >
                {copiedLink ? (
                  <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                ) : (
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Event Title + Practical Information Sheet */}
            <div className="space-y-4 p-4 sm:p-5">
              <div>
                <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-[var(--text-primary)] [overflow-wrap:anywhere] md:text-3xl">
                  {event.title}
                </h1>
                {event.description && (
                  <p className="mt-2 text-xs leading-relaxed whitespace-pre-line text-[var(--text-secondary)]">
                    {event.description}
                  </p>
                )}
              </div>

              <dl
                aria-label="Ficha prática do evento"
                className="grid gap-2.5 border-t border-[var(--border-subtle)] pt-3.5 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <Calendar
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="font-semibold text-[var(--text-primary)]">
                      Data e horário
                    </dt>
                    <dd className="text-[var(--text-secondary)]">
                      {formatEventDateLine(event.startsAt, event.endsAt)}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <DoorOpen
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="font-semibold text-[var(--text-primary)]">
                      Abertura
                    </dt>
                    <dd className="text-[var(--text-secondary)]">
                      {openingDisplay}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="font-semibold text-[var(--text-primary)]">
                      Local e endereço
                    </dt>
                    <dd className="text-[var(--text-secondary)] [overflow-wrap:anywhere]">
                      <span className="font-medium text-[var(--text-primary)]">
                        {event.venue}
                        {event.city ? ` · ${event.city}` : ''}
                      </span>
                      {event.address && (
                        <span className="mt-0.5 block">{addressDisplay}</span>
                      )}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="font-semibold text-[var(--text-primary)]">
                      Classificação e entrada
                    </dt>
                    <dd className="text-[var(--text-secondary)]">
                      {ageRatingDisplay}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Ticket
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="font-semibold text-[var(--text-primary)]">
                      Limite e reserva
                    </dt>
                    <dd className="text-[var(--text-secondary)]">
                      {limitDisplay} · Bloqueio de 10 min para Pix ou cartão
                    </dd>
                  </div>
                </div>
              </dl>

              {/* Inline Support & Terms Quick Actions (never floating over CTAs) */}
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3.5">
                <a
                  href={support.href}
                  target={support.external ? '_blank' : undefined}
                  rel={support.external ? 'noopener noreferrer' : undefined}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-[var(--status-available-border)]/40 bg-[var(--status-available-bg)] px-4 py-2 text-xs font-semibold text-[var(--status-available-fg)] transition-colors hover:bg-[var(--status-available-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {support.label}
                </a>
                <button
                  type="button"
                  onClick={() => setTermsModalOpen(true)}
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
                  Regras
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Right Column: Interactive Map / Sector List Selection */}
        <section
          aria-label="Seleção de mesas"
          className="space-y-3 md:space-y-4 lg:col-span-8"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="font-display text-xl leading-tight font-bold tracking-tight md:text-2xl">
                Escolha onde ficar
              </h2>
              {streamStatus === 'closed' ? (
                <button
                  type="button"
                  onClick={reconnectStream}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--danger)]/40 bg-red-50 px-3.5 text-xs font-semibold text-[var(--danger)] transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                >
                  <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Reconectar
                </button>
              ) : (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                    streamStatus === 'live'
                      ? 'border-[var(--status-available-border)]/35 bg-[var(--status-available-bg)] text-[var(--status-available-fg)]'
                      : 'border-[var(--status-pending-border)]/40 bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      streamStatus === 'live'
                        ? 'bg-[var(--status-available-border)]'
                        : 'bg-[var(--status-pending-border)]'
                    }`}
                  />
                  {streamStatus === 'live'
                    ? 'Tempo real ativo'
                    : streamStatus === 'reconnecting'
                      ? 'Reconectando…'
                      : 'Conectando…'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {event.displayMode === 'BOTH' && (
                <div
                  role="tablist"
                  aria-label="Modo de visualização das mesas"
                  className="grid grow basis-56 grid-cols-2 gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:flex sm:flex-none"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveViewMode === 'MAP'}
                    onClick={() => setViewMode('MAP')}
                    className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--text-primary)] md:px-3.5 ${
                      effectiveViewMode === 'MAP'
                        ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <MapIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Mapa Interativo
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveViewMode === 'LIST'}
                    onClick={() => setViewMode('LIST')}
                    className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--text-primary)] md:px-3.5 ${
                      effectiveViewMode === 'LIST'
                        ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Lista por Setores
                  </button>
                </div>
              )}

              <button
                type="button"
                aria-label={hasActiveFilters ? 'Filtrar, filtros ativos' : 'Filtrar'}
                aria-expanded={filtersOpen}
                aria-controls="table-selection-filters"
                onClick={() => setFiltersOpen((open) => !open)}
                className={`ml-auto inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] ${
                  hasActiveFilters
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Filtrar
                {hasActiveFilters && (
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                )}
              </button>
            </div>
          </div>

          <div
            id="table-selection-filters"
            hidden={!filtersOpen}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 md:px-4 md:py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Filtrar por setor"
                className="flex min-w-0 flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  aria-label="Todos os setores"
                  aria-pressed={activeSectorId === null}
                  onClick={() => setActiveSectorId(null)}
                  className={`min-h-11 cursor-pointer rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--text-primary)] ${
                    activeSectorId === null
                      ? 'border-transparent bg-[var(--cta-bg)] text-[var(--cta-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Todos
                </button>
                {event.sectors.map((sector) => {
                  const selected = activeSectorId === sector.id;
                  return (
                    <button
                      key={sector.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setActiveSectorId(selected ? null : sector.id)}
                      className={`min-h-11 max-w-full cursor-pointer truncate rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--text-primary)] ${
                        selected
                          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {sector.name}
                    </button>
                  );
                })}
              </div>

              <label className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] select-none">
                <input
                  type="checkbox"
                  checked={onlyAvailable}
                  onChange={(e) => setOnlyAvailable(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                Somente livres
              </label>
            </div>
          </div>

          {reservationError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--danger)]/40 bg-red-50 py-1.5 pr-1.5 pl-4 text-xs leading-relaxed font-medium text-[var(--danger)]"
            >
              <span className="flex items-start gap-2 py-1.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{reservationError}</span>
              </span>
              <button
                type="button"
                onClick={() => setReservationError(null)}
                aria-label="Fechar erro"
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full transition-colors hover:bg-[var(--danger)]/15 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Render Active View */}
          {event.sectors.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-12 text-center text-sm text-[var(--text-secondary)]">
              Este evento ainda não possui setores ou mesas liberadas para seleção.
            </div>
          ) : effectiveViewMode === 'MAP' ? (
            <InteractiveFloorMap
              floorPlanImageUrl={event.floorPlanImageUrl}
              sectors={event.sectors}
              currency={event.currency}
              selectedTableIds={selectedTableIds}
              activeSectorId={activeSectorId}
              onlyAvailable={onlyAvailable}
              recentTableUpdates={recentTableUpdates}
              onToggleTable={handleToggleTable}
              onSwitchToList={
                event.displayMode === 'BOTH'
                  ? () => setViewMode('LIST')
                  : undefined
              }
            />
          ) : (
            <SectorTableList
              sectors={event.sectors}
              currency={event.currency}
              selectedTableIds={selectedTableIds}
              activeSectorId={activeSectorId}
              onlyAvailable={onlyAvailable}
              recentTableUpdates={recentTableUpdates}
              onToggleTable={handleToggleTable}
            />
          )}
        </section>
      </div>

      {/* Terms & Reservation Rules Modal */}
      {termsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-terms-title"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-[var(--modal-backdrop)] p-3 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div className="animate-pop-in relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
                <h2
                  id="event-terms-title"
                  className="font-display text-lg font-bold text-[var(--text-primary)]"
                >
                  Termos de Reserva e Entrada
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTermsModalOpen(false)}
                aria-label="Fechar termos"
                className="grid size-11 cursor-pointer place-items-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3.5 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-[var(--text-secondary)]">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
                <p>
                  <strong className="text-[var(--text-primary)]">Bloqueio temporário de 10 minutos:</strong>{' '}
                  Ao avançar para o checkout, a mesa fica bloqueada exclusivamente para você por 10 minutos para conclusão via Pix ou cartão.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Ticket className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <p>
                  <strong className="text-[var(--text-primary)]">Composição transparente do preço:</strong>{' '}
                  O valor exibido detalha a tarifa base da mesa mais a taxa de conveniência da plataforma (10%), compondo o valor total final sem cobranças adicionais no pagamento.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <p>
                  <strong className="text-[var(--text-primary)]">Classificação e ocupação:</strong>{' '}
                  {ageRatingDisplay}. Respeite o limite máximo de lugares indicado na mesa selecionada.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <p>
                  <strong className="text-[var(--text-primary)]">Acesso e cancelamento de bloqueio:</strong>{' '}
                  Enquanto pendente de pagamento, o bloqueio pode ser cancelado sem custo. Após confirmado, o ingresso digital com QR Code único fica disponível em Minhas Reservas.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] px-5 py-3.5">
              <button
                type="button"
                onClick={() => {
                  handleTermsChange(true);
                  setTermsModalOpen(false);
                }}
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--cta-bg)] px-5 py-2.5 text-xs font-semibold text-[var(--cta-text)] hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Li e aceito os termos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Selection & Checkout Bar */}
      <SelectionBar
        selectedItems={selectedItems}
        currency={event.currency}
        eventSlug={event.slug}
        user={user}
        submitting={submittingReservation}
        termsAccepted={termsAccepted}
        termsError={termsError}
        onTermsChange={handleTermsChange}
        onOpenTerms={() => setTermsModalOpen(true)}
        onUpdateGuests={handleUpdateGuests}
        onRemoveTable={handleRemoveTable}
        onClearAll={handleClearSelection}
        onProceedCheckout={handleProceedCheckout}
      />

      {/* Locked Reservation Confirmation Modal -> Checkout */}
      {!checkoutEntry && !ticketReservationId && (
        <ReservationLockModal
          items={lockedReservations}
          eventTitle={event.title}
          cancellingId={cancellingReservationId}
          paidIds={paidReservationIds}
          onCancelReservation={handleCancelLockedReservation}
          onPay={setCheckoutReservationId}
          onViewTicket={setTicketReservationId}
          onExpired={() => void loadEvent(true)}
          onClose={() => {
            setLockedReservations([]);
            setPaidReservationIds(new Set());
          }}
        />
      )}

      {checkoutEntry && (
        <CheckoutDrawer
          key={checkoutEntry.reservation.id}
          reservation={checkoutEntry.reservation}
          context={{
            eventTitle: event.title,
            eventSlug: event.slug,
            startsAt: event.startsAt,
            venue: event.venue,
            city: event.city,
            tableLabel: checkoutEntry.tableLabel,
            sectorName: checkoutEntry.sectorName,
          }}
          onClose={() => setCheckoutReservationId(null)}
          onPaid={handleReservationPaid}
          onExpired={() => void loadEvent(true)}
          onBackToEvent={() => {
            const expiredId = checkoutEntry.reservation.id;
            setCheckoutReservationId(null);
            setLockedReservations((prev) =>
              prev.filter((item) => item.reservation.id !== expiredId),
            );
            void loadEvent(true);
          }}
          onViewTicket={(reservationId) => {
            setCheckoutReservationId(null);
            setTicketReservationId(reservationId);
          }}
        />
      )}

      {ticketReservationId && (
        <TicketModal
          reservationId={ticketReservationId}
          onClose={() => setTicketReservationId(null)}
        />
      )}
    </div>
  );
}
