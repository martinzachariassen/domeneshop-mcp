import { describe, expect, it } from "vitest";
import { DomeneshopClient } from "#domeneshop/index.js";
import { inTurn } from "#mcp/writeQueue.js";

const client = new DomeneshopClient("token", "secret");
const never = new AbortController().signal;

function gate() {
  let open = (): void => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

describe("inTurn", () => {
  it("runs writes to one domain in order, each after the previous one finished", async () => {
    const events: string[] = [];
    const { open, opened } = gate();
    const first = inTurn(client, 1, never, async () => {
      events.push("first starts");
      await opened;
      events.push("first ends");
    });
    const second = inTurn(client, 1, never, async () => {
      events.push("second");
    });
    await new Promise(setImmediate);
    expect(events).toEqual(["first starts"]);

    open();
    await Promise.all([first, second]);
    expect(events).toEqual(["first starts", "first ends", "second"]);
  });

  it("does not hold back another domain or another client", async () => {
    const { open, opened } = gate();
    const blocked = inTurn(client, 1, never, () => opened);

    await expect(inTurn(client, 2, never, async () => "domain 2")).resolves.toBe("domain 2");
    const other = new DomeneshopClient("token", "secret");
    await expect(inTurn(other, 1, never, async () => "other")).resolves.toBe("other");

    open();
    await blocked;
  });

  it("passes a failure to its caller and goes on with the next write", async () => {
    const failing = inTurn(client, 1, never, () => Promise.reject(new Error("boom")));
    const next = inTurn(client, 1, never, async () => "done");

    await expect(failing).rejects.toThrow("boom");
    await expect(next).resolves.toBe("done");
  });

  it("skips a write that was cancelled while it waited", async () => {
    const { open, opened } = gate();
    const controller = new AbortController();
    let ran = false;
    const blocked = inTurn(client, 1, never, () => opened);
    const cancelled = inTurn(client, 1, controller.signal, async () => {
      ran = true;
    });
    const outcome = expect(cancelled).rejects.toThrow("cancelled");
    controller.abort(new Error("cancelled"));
    open();

    await blocked;
    await outcome;
    expect(ran).toBe(false);
  });
});
