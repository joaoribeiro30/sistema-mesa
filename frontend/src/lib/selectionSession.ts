const STORAGE_PREFIX = 'sistemamesa.selection.v1:';
const SELECTION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export interface StoredEventSelection {
  selectedMap: Record<string, number>;
  tableLabels: Record<string, string>;
  viewMode?: 'MAP' | 'LIST';
  termsAccepted?: boolean;
  updatedAt: number;
}

function keyForSlug(slug: string): string {
  return `${STORAGE_PREFIX}${slug.trim().toLowerCase()}`;
}

export function readSelectionSession(slug: string): StoredEventSelection | null {
  if (!slug || typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(keyForSlug(slug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredEventSelection>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.updatedAt !== 'number' ||
      Date.now() - parsed.updatedAt > SELECTION_TTL_MS
    ) {
      window.sessionStorage.removeItem(keyForSlug(slug));
      return null;
    }

    const selectedMap: Record<string, number> = {};
    if (parsed.selectedMap && typeof parsed.selectedMap === 'object') {
      for (const [tableId, count] of Object.entries(parsed.selectedMap)) {
        if (typeof count === 'number' && Number.isFinite(count) && count >= 1) {
          selectedMap[tableId] = Math.round(count);
        }
      }
    }

    const tableLabels: Record<string, string> = {};
    if (parsed.tableLabels && typeof parsed.tableLabels === 'object') {
      for (const [tableId, label] of Object.entries(parsed.tableLabels)) {
        if (typeof label === 'string' && label.trim()) {
          tableLabels[tableId] = label.trim();
        }
      }
    }

    return {
      selectedMap,
      tableLabels,
      viewMode:
        parsed.viewMode === 'MAP' || parsed.viewMode === 'LIST'
          ? parsed.viewMode
          : undefined,
      termsAccepted: Boolean(parsed.termsAccepted),
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

export function writeSelectionSession(
  slug: string,
  data: Omit<StoredEventSelection, 'updatedAt'>,
): void {
  if (!slug || typeof window === 'undefined') return;
  try {
    const hasSelectedTables = Object.keys(data.selectedMap).length > 0;
    if (!hasSelectedTables) {
      window.sessionStorage.removeItem(keyForSlug(slug));
      return;
    }
    const payload: StoredEventSelection = {
      ...data,
      updatedAt: Date.now(),
    };
    window.sessionStorage.setItem(keyForSlug(slug), JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearSelectionSession(slug: string): void {
  if (!slug || typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(keyForSlug(slug));
  } catch {
    // Ignore storage errors
  }
}
