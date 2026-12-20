// Run the browser module in a real, isolated worker with transferable buffers.
import { Worker } from 'node:worker_threads';

export function moduleWorker(module) {
  const script = `
    import { parentPort } from 'node:worker_threads';
    globalThis.self = globalThis;
    self.postMessage = (data, buffers) => parentPort.postMessage(data, buffers);
    await import(${JSON.stringify(module.href)});
    parentPort.on('message', data => self.onmessage({data}));
  `;
  const thread = new Worker(new URL('data:text/javascript,' + encodeURIComponent(script)));
  const client = {
    postMessage: (data, transfer) => thread.postMessage(data, transfer),
    terminate: () => thread.terminate(),
  };
  thread.on('message', data => client.onmessage({data}));
  thread.on('error', error => client.onerror(error));
  return client;
}
