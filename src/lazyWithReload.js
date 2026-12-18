import { lazy } from "react";

const PREFIX = "chunk-reload-tried:";
// Dentro desta janela, uma segunda falha do mesmo import nao recarrega de novo (repassa o erro).
export const RELOAD_WINDOW_MS = 30_000;

/**
 * Decisao pura: recarregar so se nao ha marca valida, ou se a ultima tentativa
 * (timestamp em ms gravado na marca) ja passou da janela de 30 s.
 */
export function shouldReload(flagValue, now = Date.now()) {
  if (!flagValue) return true;
  const at = Number(flagValue);
  if (!Number.isFinite(at)) return false; // marca ilegivel: na duvida, nao recarrega
  return now - at >= RELOAD_WINDOW_MS;
}

export function defaultGetStorage() {
  return sessionStorage; // pode lancar SecurityError em alguns navegadores
}

/**
 * Executa o import dinamico. Se falhar (ex.: depois de um deploy o arquivo
 * antigo some e a aba aberta pede um nome que nao existe mais), recarrega a
 * pagina uma unica vez; se ja tentou ha menos de 30 s, repassa o erro.
 * A marca e por import (`key`): o sucesso de um import (ex.: App) nao rearma
 * a de outro que continua falhando (ex.: uma pagina), evitando recarga infinita.
 * Sucesso limpa so a propria marca.
 */
export async function loadWithReload(importer, {
  key = "default",
  getStorage = defaultGetStorage,
  reload = () => window.location.reload(),
  now = () => Date.now(),
} = {}) {
  const flag = PREFIX + key;
  let storage = null;
  try { storage = getStorage() || null; } catch { storage = null; }
  try {
    const mod = await importer();
    try { storage?.removeItem(flag); } catch { /* sem storage */ }
    return mod;
  } catch (err) {
    // So recarrega se a marca anti-loop puder ser lida E gravada; senao repassa o erro.
    let canReload = false;
    try {
      const t = now();
      if (storage && shouldReload(storage.getItem(flag), t)) {
        storage.setItem(flag, String(t));
        canReload = storage.getItem(flag) === String(t); // confirma que a marca persistiu
      }
    } catch { canReload = false; }
    if (!canReload) throw err;
    reload();
    return new Promise(() => {}); // a pagina esta recarregando
  }
}

/** `key`: nome estavel e unico por import (ex.: "Dashboard"). */
export function lazyWithReload(importer, key) {
  return lazy(() => loadWithReload(importer, { key }));
}
