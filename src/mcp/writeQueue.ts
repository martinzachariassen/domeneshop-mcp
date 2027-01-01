import type { DomeneshopClient } from "../domeneshop/index.js";

const lastWrites = new WeakMap<DomeneshopClient, Map<number, Promise<void>>>();

/**
 * Runs `write` after every earlier write to the same domain has finished.
 * The API has no conditional update, so two tool calls that each read and then
 * write would otherwise undo each other's change or create the record twice.
 * Only covers this process: another one can still change the domain in between.
 */
export async function inTurn<T>(
  client: DomeneshopClient,
  domainId: number,
  signal: AbortSignal,
  write: () => Promise<T>,
): Promise<T> {
  const writes = lastWrites.get(client) ?? new Map<number, Promise<void>>();
  lastWrites.set(client, writes);

  const previous = writes.get(domainId) ?? Promise.resolve();
  const result = previous.then(() => {
    signal.throwIfAborted();
    return write();
  });
  const settled = result.then(
    () => undefined,
    () => undefined,
  );
  writes.set(domainId, settled);
  try {
    return await result;
  } finally {
    if (writes.get(domainId) === settled) {
      writes.delete(domainId);
    }
  }
}
