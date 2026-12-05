import { API_BASE_URL } from './config';

export function resolveApiAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('data:') ||
    url.startsWith('blob:')
  ) {
    return url;
  }
  const normalizedBase = API_BASE_URL.replace(/\/+$/, '');
  const normalizedPath = url.startsWith('/') ? url : `/${url}`;
  return `${normalizedBase}${normalizedPath}`;
}

export function formatMinorCurrency(
  amountMinor: number,
  currency = 'BRL',
): string {
  const value = amountMinor / 100;
  try {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency || 'BRL',
    }).format(value);
  } catch {
    return `R$ ${value.toFixed(2).replace('.', ',')}`;
  }
}

export function parseMajorPriceToMinor(raw: string): number | undefined {
  const cleaned = raw.trim().replace(/[^\d.,]/g, '');
  if (!cleaned) return undefined;

  // Support both "99,50" and "99.50"
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return Math.round(parsed * 100);
}

export function formatEventDayBadge(isoUtc: string): {
  weekday: string;
  day: string;
  month: string;
  time: string;
  compactTime: string;
} {
  const date = new Date(isoUtc);
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
    .format(date)
    .replace('.', '')
    .toUpperCase();
  const day = new Intl.DateTimeFormat('pt-BR', { day: '2-digit' }).format(date);
  const month = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
    .format(date)
    .replace('.', '')
    .toUpperCase();
  const time = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = date.getMinutes();
  const compactTime =
    minutes === 0 ? `${hours}H` : `${hours}H${String(minutes).padStart(2, '0')}`;

  return { weekday, day, month, time, compactTime };
}

export function formatEventDateLine(startsAt: string, endsAt?: string): string {
  const start = new Date(startsAt);
  const datePart = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  })
    .format(start)
    .replace(/\./g, '');

  const startTime = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(start);

  const capitalized = datePart.charAt(0).toUpperCase() + datePart.slice(1);

  if (!endsAt) {
    return `${capitalized} · ${startTime}`;
  }

  const end = new Date(endsAt);
  const endTime = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(end);

  return `${capitalized} · ${startTime} – ${endTime}`;
}

export function formatLocalIsoOffset(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());

  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = pad(Math.floor(absMin / 60));
  const offM = pad(absMin % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offH}:${offM}`;
}

export function dateInputToStartIso(dateStr: string): string | undefined {
  if (!dateStr) return undefined;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return undefined;
  return formatLocalIsoOffset(new Date(y, m - 1, d, 0, 0, 0));
}

export function dateInputToEndIso(dateStr: string): string | undefined {
  if (!dateStr) return undefined;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return undefined;
  return formatLocalIsoOffset(new Date(y, m - 1, d, 23, 59, 59));
}

export function toDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export type DatePreset = 'all' | 'today' | 'tomorrow' | 'weekend' | 'month';

export function getDatePresetBounds(preset: DatePreset): {
  fromDate: string;
  toDate: string;
} {
  const now = new Date();
  if (preset === 'all') {
    return { fromDate: '', toDate: '' };
  }
  if (preset === 'today') {
    const today = toDateInputValue(now);
    return { fromDate: today, toDate: today };
  }
  if (preset === 'tomorrow') {
    const tmrw = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const val = toDateInputValue(tmrw);
    return { fromDate: val, toDate: val };
  }
  if (preset === 'weekend') {
    const day = now.getDay(); // 0 = Sun, 5 = Fri, 6 = Sat
    const daysUntilFri = day <= 5 ? 5 - day : 6;
    const friday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + (day === 0 ? 0 : daysUntilFri),
    );
    const sunday = new Date(
      friday.getFullYear(),
      friday.getMonth(),
      friday.getDate() + (day === 0 ? 0 : 2),
    );
    return {
      fromDate: toDateInputValue(day === 6 ? now : friday),
      toDate: toDateInputValue(sunday),
    };
  }
  // month: next 30 days
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30);
  return {
    fromDate: toDateInputValue(now),
    toDate: toDateInputValue(end),
  };
}

const FALLBACK_GRADIENTS = [
  'linear-gradient(135deg, #fff1f2, #fecdd3)',
  'linear-gradient(135deg, #eff6ff, #bfdbfe)',
  'linear-gradient(135deg, #f5f3ff, #ddd6fe)',
  'linear-gradient(135deg, #ecfdf5, #a7f3d0)',
  'linear-gradient(135deg, #fff7ed, #fed7aa)',
];

export function getEventFallbackGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_GRADIENTS[hash % FALLBACK_GRADIENTS.length];
}

const CANONICAL_CATEGORY_LABELS: Record<string, string> = {
  musica: 'Música',
  eletronica: 'Eletrônica',
  festival: 'Festival',
  gastronomia: 'Gastronomia',
  show: 'Show',
  'stand-up': 'Stand-up',
  standup: 'Stand-up',
  'stand up': 'Stand-up',
  pagode: 'Pagode',
  samba: 'Samba',
  sertanejo: 'Sertanejo',
  rock: 'Rock',
  pop: 'Pop',
  teatro: 'Teatro',
  comedia: 'Comédia',
  jazz: 'Jazz',
};

export function canonicalCategoryKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function normalizeCategoryLabel(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  const key = canonicalCategoryKey(cleaned);
  if (CANONICAL_CATEGORY_LABELS[key]) {
    return CANONICAL_CATEGORY_LABELS[key];
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function deduplicateCategories(categories: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const raw of categories) {
    const label = normalizeCategoryLabel(raw);
    if (!label) continue;
    const key = canonicalCategoryKey(label);
    if (!byKey.has(key)) {
      byKey.set(key, label);
    }
  }
  return Array.from(byKey.values());
}

export function formatTimeOnly(isoUtc: string | null | undefined): string | null {
  if (!isoUtc) return null;
  const date = new Date(isoUtc);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const DEFAULT_SUPPORT_WHATSAPP =
  (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined)?.trim() ||
  'https://wa.me/5511999990000';

export function resolveSupportLink(
  supportContact?: string | null,
  eventTitle?: string,
): { href: string; label: string; external: boolean } {
  const greeting = eventTitle
    ? `Olá! Preciso de atendimento sobre o evento "${eventTitle}" no Sistema MESA.`
    : 'Olá! Preciso de ajuda com minha reserva no Sistema MESA.';

  const trimmed = supportContact?.trim() ?? '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    const isWhatsApp = /wa\.me|whatsapp\.com/i.test(trimmed);
    const separator = trimmed.includes('?') ? '&' : '?';
    const href =
      isWhatsApp && !trimmed.includes('text=')
        ? `${trimmed}${separator}text=${encodeURIComponent(greeting)}`
        : trimmed;
    return {
      href,
      label: isWhatsApp ? 'Falar no WhatsApp' : 'Canal de suporte',
      external: true,
    };
  }

  if (trimmed.includes('@') && !trimmed.includes(' ')) {
    return {
      href: `mailto:${trimmed}?subject=${encodeURIComponent(
        eventTitle ? `Suporte — ${eventTitle}` : 'Suporte Sistema MESA',
      )}`,
      label: trimmed,
      external: false,
    };
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 10 && digits.length <= 15) {
    const intlDigits =
      digits.length <= 11 && !digits.startsWith('55') ? `55${digits}` : digits;
    return {
      href: `https://wa.me/${intlDigits}?text=${encodeURIComponent(greeting)}`,
      label: `WhatsApp ${trimmed}`,
      external: true,
    };
  }

  const sep = DEFAULT_SUPPORT_WHATSAPP.includes('?') ? '&' : '?';
  return {
    href: `${DEFAULT_SUPPORT_WHATSAPP}${sep}text=${encodeURIComponent(greeting)}`,
    label: 'Atendimento WhatsApp',
    external: true,
  };
}
