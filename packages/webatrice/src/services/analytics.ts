// Runtime analytics configuration is optional. Until a fresh measurement ID
// arrives, trackEvent drops events and no Google script is loaded.

export type AnalyticsEventName =
  | 'deck_opened'
  | 'game_deck_submitted';

function gtag(...args: unknown[]) {
  window.dataLayer!.push(args);
}

async function loadMeasurementId(): Promise<string | undefined> {
  try {
    // A previous worker may control the first load after an upgrade.
    // Bypass it for this request and skip the browser's HTTP cache too.
    const response = await fetch(`${import.meta.env.BASE_URL}env.json?sw-disable`, { cache: 'no-store' });
    if (response.ok) {
      const id = (await response.json())?.RR_GA_KEY;
      if (typeof id === 'string' && /^G-[A-Z0-9]+$/.test(id)) {
        return id;
      }
    }
  } catch {
    // Offline or malformed configuration leaves analytics disabled.
  }
}

export async function initAnalytics(): Promise<void> {
  if (typeof window === 'undefined' || window.gtag === gtag) {
    return;
  }
  const measurementId = await loadMeasurementId();
  if (!measurementId || typeof window.gtag === 'function') {
    return;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = gtag;

  const loader = document.createElement('script');
  loader.async = true;
  loader.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(loader);

  gtag('js', new Date());
  gtag('config', measurementId);
}

export function trackEvent(
  name: AnalyticsEventName,
  params?: Record<string, string | number | boolean | undefined>,
): void {
  // A tag supplied by the host page is not an opt-in for Webatrice.
  if (typeof window === 'undefined' || window.gtag !== gtag) {
    return;
  }
  try {
    gtag('event', name, params);
  } catch {
    // Swallow — an analytics hiccup should never surface to the user.
  }
}
