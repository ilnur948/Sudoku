let reg = null;
let waitingWorker = null;
let refreshing = false;

export function initSW({ onUpdateAvailable, onOfflineReady } = {}) {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', async () => {
    try {
      reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });

      if (reg.waiting) {
        waitingWorker = reg.waiting;
        onUpdateAvailable?.(waitingWorker);
      }

      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            waitingWorker = nw;
            onUpdateAvailable?.(nw);
          }
        });
      });

      if (reg.active && !navigator.serviceWorker.controller) {
        onOfflineReady?.();
      }
    } catch (e) {
      console.warn('SW registration failed', e);
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

export async function checkForUpdates() {
  if (!reg) return { status: 'no-sw' };
  try {
    await reg.update();
    if (reg.waiting) {
      waitingWorker = reg.waiting;
      return { status: 'update-found', worker: reg.waiting };
    }
    return { status: 'up-to-date' };
  } catch (e) {
    return { status: 'offline' };
  }
}

export function applyUpdate() {
  if (waitingWorker) waitingWorker.postMessage('SKIP_WAITING');
}
