export interface SwPrecacheProgress {
  readonly cached: number;
  readonly total: number;
  readonly ratio: number;
  readonly buildId?: string;
}

export interface SwUpdateCallbacks {
  readonly onPrecacheProgress?: (progress: SwPrecacheProgress) => void;
  readonly onOfflineReady?: () => void;
  readonly onUpdateReady?: (info: { readonly buildId?: string }) => void;
}

export interface SwRegistrationHandle {
  readonly registration: ServiceWorkerRegistration | null;
  readonly dispose: () => void;
  /** Checks for a background update politely (never interrupts gameplay). */
  readonly checkForUpdates: () => Promise<void>;
}

/**
 * Registers ./sw.js strictly scoped to './' so /bramblewick/ and /bramblewick/preview/
 * remain completely isolated PWAs.
 *
 * Update policy: new versions download silently in the background and stay in the
 * waiting state until the player's NEXT launch (we never call SKIP_WAITING mid-wash).
 */
export async function registerServiceWorker(
  callbacks: SwUpdateCallbacks = {},
): Promise<SwRegistrationHandle> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return {
      registration: null,
      dispose: () => undefined,
      checkForUpdates: async () => undefined,
    };
  }

  const onMessage = (event: MessageEvent) => {
    const data = event.data as
      | { type?: string; cached?: number; total?: number; buildId?: string }
      | undefined;
    if (!data || typeof data.type !== 'string') return;

    if (
      data.type === 'SW_PRECACHE_PROGRESS' &&
      typeof data.cached === 'number' &&
      typeof data.total === 'number' &&
      data.total > 0
    ) {
      callbacks.onPrecacheProgress?.({
        cached: data.cached,
        total: data.total,
        ratio: Math.max(0, Math.min(1, data.cached / data.total)),
        buildId: data.buildId,
      });
    } else if (data.type === 'SW_OFFLINE_READY') {
      callbacks.onOfflineReady?.();
    }
  };

  navigator.serviceWorker.addEventListener('message', onMessage);

  try {
    const registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });

    const notifyIfWaiting = () => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        callbacks.onUpdateReady?.({});
      }
    };

    notifyIfWaiting();

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed') {
          if (navigator.serviceWorker.controller) {
            callbacks.onUpdateReady?.({});
          } else {
            callbacks.onOfflineReady?.();
          }
        }
      });
    });

    return {
      registration,
      dispose: () => {
        navigator.serviceWorker.removeEventListener('message', onMessage);
      },
      checkForUpdates: async () => {
        try {
          await registration.update();
        } catch {
          // Offline or transient failure: ignore silently
        }
      },
    };
  } catch {
    navigator.serviceWorker.removeEventListener('message', onMessage);
    return {
      registration: null,
      dispose: () => undefined,
      checkForUpdates: async () => undefined,
    };
  }
}
