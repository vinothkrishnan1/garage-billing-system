// Tracks whether the backend seems to be waking up (Render free tier sleeps after ~15 minutes idle),
// so the UI can tell the user what is happening instead of showing a silent spinner.

export type ServerStatus = 'ok' | 'slow' | 'retrying';

// A request still pending after this long is almost certainly a cold start
export const SLOW_AFTER_MS = 5000;
// Ping the server again if we haven't heard from it for this long
export const WARM_UP_AFTER_IDLE_MS = 4 * 60 * 1000;

let slowCount = 0; // requests that have been pending longer than SLOW_AFTER_MS
let retryCount = 0; // requests currently waiting to be retried
let lastAliveAt = 0; // last time the server answered anything
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export const getServerStatus = (): ServerStatus => (retryCount > 0 ? 'retrying' : slowCount > 0 ? 'slow' : 'ok');

export const subscribeServerStatus = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// Call when a request starts; call the returned function exactly when it finishes (success or failure).
export const trackRequestStart = (): (() => void) => {
  let markedSlow = false;
  let finished = false;
  const timer = setTimeout(() => {
    if (finished) return;
    markedSlow = true;
    slowCount++;
    emit();
  }, SLOW_AFTER_MS);

  return () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    if (markedSlow) {
      slowCount = Math.max(0, slowCount - 1);
      emit();
    }
  };
};

export const beginRetryWait = (): (() => void) => {
  retryCount++;
  emit();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    retryCount = Math.max(0, retryCount - 1);
    emit();
  };
};

export const markServerAlive = () => {
  lastAliveAt = Date.now();
};

export const shouldWarmUp = (): boolean => Date.now() - lastAliveAt > WARM_UP_AFTER_IDLE_MS;

// Fire-and-forget request to the (cheap, public, no-database) health endpoint. This starts the
// cold start early, for example while the user is still typing their password.
// no-cors: we do not need to read the answer, only to reach the server, so CORS can never get in the way.
export const warmUp = async (healthUrl: string): Promise<void> => {
  const stop = trackRequestStart();
  try {
    await fetch(healthUrl, { mode: 'no-cors', cache: 'no-store' });
    markServerAlive();
  } catch {
    /* the real requests will retry and report errors; nothing to do here */
  } finally {
    stop();
  }
};
