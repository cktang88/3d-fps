// Overlap an optional CPU texture job with the rest of the load. Take
// the buffers once. A late or blocked job is cancelled without adding a
// timeout or a wait at the point where the textures are needed.
export function startTextureBake(factory, valid, input) {
  let worker, result;
  const stop = () => {
    worker?.terminate();
    worker = null;
  };
  try {
    worker = factory();
    worker.onmessage = ({data}) => {
      if (worker && valid(data)) result = data;
      stop();
    };
    worker.onerror = e => { e.preventDefault?.(); stop(); };
    worker.onmessageerror = stop;
    if (input !== undefined) worker.postMessage(input);
  } catch {
    stop();
  }
  return () => {
    stop();
    const pixels = result;
    result = undefined;
    return pixels;
  };
}
