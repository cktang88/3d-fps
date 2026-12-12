// Remain independent of the page event loop. The game can stop inside a
// synchronous call, without ever reaching the next animation callback.
const phases = ['simulation', 'worldPhysics', 'cameraAndEffects', 'render', 'waitingForFrame'];
const timeout = 5000, retention = 24 * 60 * 60 * 1000;
let marker = -1, last = 0, counters = null, saved = false, previous = null;

// At most one small local diagnostic per origin. Never write in a healthy
// frame, and keep running without storage in restricted browsing contexts.
function storage(write) {
  try {
    const open = indexedDB.open('ironline-diagnostics', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('watch');
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (!db.objectStoreNames.contains('watch')) return;
        const store = db.transaction('watch', 'readwrite').objectStore('watch');
        if (write) {
          store.put(write, 'last');
        } else {
          const read = store.get('last');
          read.onsuccess = () => {
            const event = read.result;
            if (!event) return;
            if (Date.now() - event.at > retention) store.delete('last');
            else if (!previous) self.postMessage(event);
          };
        }
      } catch { /* A closing or restricted database must not stop monitoring. */ }
      finally { db.close(); }
    };
  } catch { /* IndexedDB is optional. */ }
}

self.onmessage = ({ data }) => {
  if (typeof data !== 'number') { counters = data; return; }
  marker = data;
  last = performance.now();
  saved = false;
  if (marker < 0) counters = null;
};

setInterval(() => {
  const elapsed = performance.now() - last;
  if (marker < 0 || saved || elapsed < timeout) return;
  saved = true;
  previous = {
    at: Date.now(), frame: Math.floor(marker / 8), phase: phases[marker % 8],
    observedGapMs: Math.round(elapsed), counters,
  };
  storage(previous);
  self.postMessage(previous);
}, 500);
storage();
