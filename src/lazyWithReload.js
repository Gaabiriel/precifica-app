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
export async function loadWithReload(importer, {
  storage = typeof sessionStorage !== "undefined" ? sessionStorage : null,
  reload = () => window.location.reload(),
} = {}) {
  const get = () => { try { return storage?.getItem(FLAG); } catch { return null; } };
  const set = (v) => { try { v ? storage?.setItem(FLAG, "1") : storage?.removeItem(FLAG); } catch { /* sem storage */ } };
  try {
    const mod = await importer();
    set(false);
    return mod;
  } catch (err) {
    if (!shouldReload(get())) throw err;
    set(true);
    reload();
    return new Promise(() => {}); // a pagina esta recarregando
  }
}

export function lazyWithReload(importer) {
  return lazy(() => loadWithReload(importer));
}
