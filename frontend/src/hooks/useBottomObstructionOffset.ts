import { useEffect, useState } from 'react';

const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE']);

function measureExternalBottomObstruction(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return 0;
  }

  const viewportH = window.innerHeight;
  if (viewportH <= 0) return 0;

  let maxClearance = 0;
  const candidates = new Set<Element>();

  for (const child of Array.from(document.body.children)) {
    if (child.id === 'root' || IGNORED_TAGS.has(child.tagName)) continue;
    candidates.add(child);
    for (const nested of Array.from(child.querySelectorAll('*'))) {
      if (!IGNORED_TAGS.has(nested.tagName)) {
        candidates.add(nested);
      }
    }
    if (child.shadowRoot) {
      for (const shadowEl of Array.from(child.shadowRoot.querySelectorAll('*'))) {
        if (!IGNORED_TAGS.has(shadowEl.tagName)) {
          candidates.add(shadowEl);
        }
      }
    }
  }

  for (const el of candidates) {
    const style = window.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      Number.parseFloat(style.opacity || '1') === 0
    ) {
      continue;
    }

    const isFixedLike = style.position === 'fixed' || style.position === 'sticky';
    const isIframe = el.tagName === 'IFRAME';
    if (!isFixedLike && !isIframe) continue;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || rect.height > 160) continue;

    // Detect badges/iframes anchored near the bottom edge of the viewport (e.g. Powered by Netlify)
    if (rect.bottom >= viewportH - 96 && rect.top >= viewportH - 180) {
      const clearance = Math.ceil(viewportH - rect.top + 8);
      if (clearance > maxClearance) {
        maxClearance = clearance;
      }
    }
  }

  return Math.min(160, Math.max(0, maxClearance));
}

/**
 * Measures any third-party fixed badge/iframe near the bottom of `document.body`
 * (such as the "Powered by Netlify" iframe) and exposes `--external-bottom-offset`
 * so bottom-anchored CTAs (`SelectionBar`, mobile sheets) never get intercepted.
 */
export function useBottomObstructionOffset(): number {
  const [offsetPx, setOffsetPx] = useState<number>(() =>
    measureExternalBottomObstruction(),
  );

  useEffect(() => {
    let rafId = 0;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => scheduleMeasure())
        : null;

    function syncObservedNodes() {
      if (!resizeObserver) return;
      resizeObserver.disconnect();
      for (const child of Array.from(document.body.children)) {
        if (child.id === 'root' || IGNORED_TAGS.has(child.tagName)) continue;
        resizeObserver.observe(child);
        for (const iframe of Array.from(child.querySelectorAll('iframe'))) {
          resizeObserver.observe(iframe);
        }
      }
    }

    function applyMeasurement() {
      const next = measureExternalBottomObstruction();
      document.documentElement.style.setProperty(
        '--external-bottom-offset',
        `${next}px`,
      );
      setOffsetPx((prev) => (prev === next ? prev : next));
    }

    function scheduleMeasure() {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        applyMeasurement();
      });
    }

    syncObservedNodes();
    applyMeasurement();

    const rootEl = document.getElementById('root');
    const mutationObserver = new MutationObserver((mutations) => {
      const hasExternalMutation = mutations.some(
        (m) => !rootEl || !rootEl.contains(m.target),
      );
      if (!hasExternalMutation) return;
      syncObservedNodes();
      scheduleMeasure();
    });

    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'height', 'hidden'],
    });

    window.addEventListener('resize', scheduleMeasure, { passive: true });
    window.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.addEventListener('load', scheduleMeasure);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure);
      window.removeEventListener('load', scheduleMeasure);
    };
  }, []);

  return offsetPx;
}
