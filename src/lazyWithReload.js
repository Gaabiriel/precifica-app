import { lazy } from "react";

const FLAG = "chunk-reload-tried";

/** Decisao pura: recarregar so se ainda nao tentou nesta sessao. */
export function shouldReload(flagValue) {
  return !flagValue;
}

/**
 * Executa o import dinamico. Se falhar (ex.: depois de um deploy o arquivo
 * antigo some e a aba aberta pede um nome que nao existe mais), recarrega a
 * pagina uma unica vez; se ja tentou, repassa o erro. Sucesso limpa a marca.
 */
export function defaultGetStorage() {
  return sessionStorage; // pode lancar SecurityError em alguns navegadores
}

export async function loadWithReload(importer, {
  getStorage = defaultGetStorage,
  reload = () => window.location.reload(),
} = {}) {
  let storage = null;
  try { storage = getStorage() || null; } catch { storage = null; }
  try {
    const mod = await importer();
    try { storage?.removeItem(FLAG); } catch { /* sem storage */ }
    return mod;
  } catch (err) {
    // So recarrega se a marca anti-loop puder ser lida E gravada; senao repassa o erro.
    let canReload = false;
    try {
      if (storage && shouldReload(storage.getItem(FLAG))) {
        storage.setItem(FLAG, "1");
        canReload = true;
      }
    } catch { canReload = false; }
    if (!canReload) throw err;
    reload();
    return new Promise(() => {}); // a pagina esta recarregando
  }
}

export function lazyWithReload(importer) {
  return lazy(() => loadWithReload(importer));
}
