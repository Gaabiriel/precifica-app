import { describe, it, expect, vi } from "vitest";
import { shouldReload, loadWithReload } from "./lazyWithReload.js";

const makeStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};

describe("shouldReload", () => {
  it("recarrega so quando ainda nao tentou", () => {
    expect(shouldReload(null)).toBe(true);
    expect(shouldReload("1")).toBe(false);
  });
});

describe("loadWithReload", () => {
  it("devolve o modulo e limpa a marca em caso de sucesso", async () => {
    const storage = makeStorage();
    storage.setItem("chunk-reload-tried", "1");
    const reload = vi.fn();
    const mod = { default: 1 };
    await expect(loadWithReload(() => Promise.resolve(mod), { storage, reload })).resolves.toBe(mod);
    expect(storage.getItem("chunk-reload-tried")).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it("na primeira falha marca e recarrega uma vez", async () => {
    const storage = makeStorage();
    const reload = vi.fn();
    const p = loadWithReload(() => Promise.reject(new Error("404")), { storage, reload });
    await new Promise((r) => setTimeout(r, 0));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem("chunk-reload-tried")).toBe("1");
    expect(p).toBeInstanceOf(Promise);
  });

  it("na segunda falha repassa o erro sem recarregar", async () => {
    const storage = makeStorage();
    storage.setItem("chunk-reload-tried", "1");
    const reload = vi.fn();
    await expect(loadWithReload(() => Promise.reject(new Error("404")), { storage, reload })).rejects.toThrow("404");
    expect(reload).not.toHaveBeenCalled();
  });

  it("funciona sem storage (so recarrega, sem quebrar)", async () => {
    const reload = vi.fn();
    loadWithReload(() => Promise.reject(new Error("x")), { storage: null, reload });
    await new Promise((r) => setTimeout(r, 0));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
