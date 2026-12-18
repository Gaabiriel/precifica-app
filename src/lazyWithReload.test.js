import { describe, it, expect, vi } from "vitest";
import { shouldReload, loadWithReload, RELOAD_WINDOW_MS } from "./lazyWithReload.js";

const makeStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const FLAG = (key) => `chunk-reload-tried:${key}`;
const fail = () => Promise.reject(new Error("404"));
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("shouldReload", () => {
  it("recarrega quando ainda nao tentou", () => {
    expect(shouldReload(null, 1000)).toBe(true);
  });
  it("nao recarrega dentro da janela de 30 s; recarrega depois dela", () => {
    expect(shouldReload("1000", 1000 + RELOAD_WINDOW_MS - 1)).toBe(false);
    expect(shouldReload("1000", 1000 + RELOAD_WINDOW_MS)).toBe(true);
  });
  it("marca ilegivel: nao recarrega", () => {
    expect(shouldReload("1", Number.NaN)).toBe(false);
    expect(shouldReload("abc", 5)).toBe(false);
  });
});

describe("loadWithReload", () => {
  it("devolve o modulo e limpa a propria marca em caso de sucesso", async () => {
    const storage = makeStorage();
    storage.setItem(FLAG("A"), "1");
    const reload = vi.fn();
    const mod = { default: 1 };
    await expect(loadWithReload(() => Promise.resolve(mod), { key: "A", getStorage: () => storage, reload })).resolves.toBe(mod);
    expect(storage.getItem(FLAG("A"))).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it("na primeira falha grava a hora e recarrega uma vez", async () => {
    const storage = makeStorage();
    const reload = vi.fn();
    const p = loadWithReload(fail, { key: "A", getStorage: () => storage, reload, now: () => 5000 });
    await tick();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(FLAG("A"))).toBe("5000");
    expect(p).toBeInstanceOf(Promise);
  });

  it("segunda falha do mesmo import dentro de 30 s repassa o erro sem recarregar", async () => {
    const storage = makeStorage();
    storage.setItem(FLAG("A"), "5000");
    const reload = vi.fn();
    await expect(loadWithReload(fail, { key: "A", getStorage: () => storage, reload, now: () => 5000 + RELOAD_WINDOW_MS - 1 })).rejects.toThrow("404");
    expect(reload).not.toHaveBeenCalled();
  });

  it("falha depois de passados 30 s da ultima recarga pode recarregar de novo (novo deploy)", async () => {
    const storage = makeStorage();
    storage.setItem(FLAG("A"), "5000");
    const reload = vi.fn();
    loadWithReload(fail, { key: "A", getStorage: () => storage, reload, now: () => 5000 + RELOAD_WINDOW_MS });
    await tick();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(FLAG("A"))).toBe(String(5000 + RELOAD_WINDOW_MS));
  });

  it("encadeado: o sucesso de um import (App) nao rearma a marca de outro que falha (Dashboard)", async () => {
    const storage = makeStorage(); // sessionStorage sobrevive ao reload
    const reload = vi.fn();
    let t = 1000;
    const opts = (key) => ({ key, getStorage: () => storage, reload, now: () => t });
    const app = () => Promise.resolve({ default: "App" });

    // Carga 1: App carrega, Dashboard falha -> recarrega
    await loadWithReload(app, opts("App"));
    loadWithReload(fail, opts("Dashboard"));
    await tick();
    expect(reload).toHaveBeenCalledTimes(1);

    // Carga 2 (apos o reload): App carrega de novo (limpa so a marca do App); Dashboard falha de novo
    t += 2000;
    await loadWithReload(app, opts("App"));
    await expect(loadWithReload(fail, opts("Dashboard"))).rejects.toThrow("404");
    expect(reload).toHaveBeenCalledTimes(1); // nada de recarga infinita
  });

  it("marcas de imports diferentes sao independentes", async () => {
    const storage = makeStorage();
    const reload = vi.fn();
    loadWithReload(fail, { key: "A", getStorage: () => storage, reload, now: () => 1 });
    await tick();
    loadWithReload(fail, { key: "B", getStorage: () => storage, reload, now: () => 2 });
    await tick();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("sem storage nao recarrega (evita loop) e repassa o erro", async () => {
    const reload = vi.fn();
    await expect(loadWithReload(() => Promise.reject(new Error("x")), { getStorage: () => null, reload })).rejects.toThrow("x");
    expect(reload).not.toHaveBeenCalled();
  });

  it("getItem lancando: nao recarrega e repassa o erro", async () => {
    const reload = vi.fn();
    const storage = { getItem: () => { throw new Error("denied"); }, setItem: () => {}, removeItem: () => {} };
    await expect(loadWithReload(() => Promise.reject(new Error("x")), { getStorage: () => storage, reload })).rejects.toThrow("x");
    expect(reload).not.toHaveBeenCalled();
  });

  it("setItem lancando: nao recarrega e repassa o erro", async () => {
    const reload = vi.fn();
    const storage = { getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => {} };
    await expect(loadWithReload(() => Promise.reject(new Error("x")), { getStorage: () => storage, reload })).rejects.toThrow("x");
    expect(reload).not.toHaveBeenCalled();
  });

  it("setItem que nao persiste (sem lancar): nao recarrega e repassa o erro", async () => {
    const reload = vi.fn();
    const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    await expect(loadWithReload(() => Promise.reject(new Error("x")), { getStorage: () => storage, reload })).rejects.toThrow("x");
    expect(reload).not.toHaveBeenCalled();
  });

  it("acesso ao sessionStorage lancando nao quebra um import com sucesso", async () => {
    const reload = vi.fn();
    const mod = { default: 2 };
    const getStorage = () => { throw new Error("SecurityError"); };
    await expect(loadWithReload(() => Promise.resolve(mod), { getStorage, reload })).resolves.toBe(mod);
    expect(reload).not.toHaveBeenCalled();
  });

  it("removeItem lancando nao quebra um import com sucesso", async () => {
    const storage = { getItem: () => null, setItem: () => {}, removeItem: () => { throw new Error("x"); } };
    const mod = { default: 3 };
    await expect(loadWithReload(() => Promise.resolve(mod), { getStorage: () => storage, reload: vi.fn() })).resolves.toBe(mod);
  });
});
