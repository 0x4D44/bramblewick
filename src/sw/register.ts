export interface SwUpdateCallbacks {
  onUpdateReady?: () => void;
}

/**
 * Registers ./sw.js strictly scoped to './' so /bramblewick/ and /bramblewick/preview/
 * remain completely isolated PWAs. Updates download silently in the background and
 * take effect on the next launch.
 */
export async function registerServiceWorker(
  callbacks: SwUpdateCallbacks = {},
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });

    const notifyIfWaiting = () => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        callbacks.onUpdateReady?.();
      }
    };

    notifyIfWaiting();

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          callbacks.onUpdateReady?.();
        }
      });
    });

    return registration;
  } catch {
    return null;
  }
}
