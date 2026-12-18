// Otimizador de fotos já enviadas + varredura de arquivos sem uso (Configurações → "Fotos").
//
// Regras de segurança:
// - só mexe em URLs do bucket e na pasta da própria conta (`<ownerId>/...`);
// - o arquivo antigo só é apagado depois que TODAS as linhas que o referenciam foram gravadas;
// - qualquer falha numa foto desfaz as linhas já trocadas, apaga as variantes recém-enviadas
//   e mantém a original;
// - a varredura nunca apaga arquivos referenciados nem com menos de 24 h.
import { supabase } from "./supabaseClient";
import {
  BUCKET, LOGO_MAX, isOptimizedUrl, storagePathFromUrl, makeVariants, uploadVariants, resizeToBlob,
} from "./images";

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE = 1000;
const LOGO_REDUCED_PREFIX = "logo-r-";
const CACHE = "31536000";

/** @typedef {{ table: "products"|"materials"|"profiles", id: string, column: "image_urls"|"image_url"|"logo_url" }} Ref */

// ---- Funções puras ----

/** Junta todas as URLs referenciadas pela conta: URL → lista de Ref. */
export function collectReferences({ products = [], materials = [], profile = null }) {
  const refs = new Map();
  const add = (url, ref) => {
    if (!url || typeof url !== "string") return;
    if (!refs.has(url)) refs.set(url, []);
    refs.get(url).push(ref);
  };
  for (const [table, rows] of [["products", products], ["materials", materials]]) {
    for (const row of rows || []) {
      const seen = new Set();
      for (const url of row.image_urls || []) {
        if (seen.has(url)) continue; // mesma URL duas vezes na lista = uma Ref (patchFor troca todas)
        seen.add(url);
        add(url, { table, id: row.id, column: "image_urls" });
      }
      add(row.image_url, { table, id: row.id, column: "image_url" });
    }
  }
  if (profile) add(profile.logo_url, { table: "profiles", id: profile.id, column: "logo_url" });
  return refs;
}

const isLogoRef = (refs) => refs.some((r) => r.column === "logo_url");

/** URLs de fotos (não logo) do bucket que ainda não estão no formato otimizado. */
export function urlsToOptimize(refs) {
  const out = [];
  for (const [url, list] of refs) {
    if (!storagePathFromUrl(url)) continue;
    if (isOptimizedUrl(url)) continue;
    if (isLogoRef(list)) continue;
    out.push(url);
  }
  return out;
}

/** URL da logo se ela é do bucket e ainda não foi reduzida (`<owner>/logo-r-<uuid>.png`). */
export function logoToOptimize(refs) {
  for (const [url, list] of refs) {
    if (!isLogoRef(list)) continue;
    const path = storagePathFromUrl(url);
    if (!path) return null;
    const name = path.slice(path.indexOf("/") + 1);
    return name.startsWith(LOGO_REDUCED_PREFIX) ? null : url;
  }
  return null;
}

/** Patch para gravar na linha trocando oldUrl por newUrl na coluna. */
export function patchFor(row, column, oldUrl, newUrl) {
  if (column === "image_urls") {
    return { image_urls: (row.image_urls || []).map((u) => (u === oldUrl ? newUrl : u)) };
  }
  return { [column]: row[column] === oldUrl ? newUrl : row[column] };
}

/** Arquivos da pasta da conta que nenhuma linha referencia e têm mais de 24 h. */
export function findOrphans(files, ownerId, referencedUrls, now) {
  const referenced = new Set();
  for (const url of referencedUrls) {
    const p = storagePathFromUrl(url);
    if (p) referenced.add(p);
  }
  const out = [];
  for (const f of files || []) {
    if (!f || !f.name || !f.created_at) continue; // pastas / entradas sem data
    const created = new Date(f.created_at).getTime();
    if (!Number.isFinite(created) || now.getTime() - created < DAY_MS) continue;
    const path = `${ownerId}/${f.name}`;
    if (referenced.has(path)) continue;
    const mainOfThumb = path.replace(/_t\.(webp|jpg)$/, "_m.$1");
    if (mainOfThumb !== path && referenced.has(mainOfThumb)) continue;
    out.push({ path, size: Number(f.metadata?.size) || 0 });
  }
  return out;
}

// ---- Acesso ao Supabase ----

// Pede páginas até vir uma VAZIA: o servidor pode limitar cada resposta a menos linhas
// que PAGE (max-rows), e parar na primeira página curta deixaria linhas de fora.
async function fetchAllPaged(build) {
  const rows = [];
  for (;;) {
    const { data, error } = await build().range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) return rows;
    rows.push(...data);
  }
}

/** Produtos (inclusive excluídos), materiais e perfil da conta, só com as colunas de imagem. */
export async function loadAccountImages(ownerId) {
  const [products, materials, prof] = await Promise.all([
    fetchAllPaged(() => supabase.from("products").select("id, image_urls, image_url").eq("owner_id", ownerId).order("id")),
    fetchAllPaged(() => supabase.from("materials").select("id, image_urls, image_url").eq("owner_id", ownerId).order("id")),
    supabase.from("profiles").select("id, logo_url").eq("id", ownerId).single(),
  ]);
  if (prof.error) throw prof.error;
  return { products, materials, profile: prof.data };
}

const ownerColumn = (table) => (table === "profiles" ? "id" : "owner_id");

// Grava o patch numa linha; confirma que a linha foi realmente alterada (RLS pode filtrar em silêncio).
// Nunca lança: erro de rede vira retorno, pra quem chama poder desfazer com segurança.
async function updateRow(ownerId, table, id, patch) {
  try {
    const { data, error } = await supabase.from(table).update(patch)
      .eq("id", id).eq(ownerColumn(table), ownerId).select("id");
    if (error) return error;
    if (!data || data.length === 0) return new Error("Linha não atualizada");
    return null;
  } catch (e) {
    return e || new Error("Falha ao gravar");
  }
}

const imageColumns = (table) => (table === "profiles" ? ["logo_url"] : ["image_urls", "image_url"]);

// Lê a linha atual (pode ter mudado desde o carregamento, ex.: produto editado durante a otimização).
async function readRow(ownerId, table, id) {
  try {
    const { data, error } = await supabase.from(table).select(["id", ...imageColumns(table)].join(", "))
      .eq("id", id).eq(ownerColumn(table), ownerId).maybeSingle();
    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}

// Troca oldUrls → newUrl em todas as Refs (um update por linha). Em falha, desfaz o que já gravou.
// Devolve { ok, reverted } — reverted=false quando nem o desfazer funcionou.
async function replaceInRows(ownerId, refsByUrl, newUrl) {
  const byRow = new Map();
  for (const [oldUrl, refs] of refsByUrl) {
    for (const ref of refs) {
      const key = `${ref.table}:${ref.id}`;
      if (!byRow.has(key)) byRow.set(key, { ref, pairs: [] });
      byRow.get(key).pairs.push({ column: ref.column, oldUrl });
    }
  }
  const done = []; // { table, id, before }
  for (const { ref, pairs } of byRow.values()) {
    const row = await readRow(ownerId, ref.table, ref.id);
    if (!row) return { ok: false, reverted: await revert(ownerId, done) };
    let next = { ...row };
    const patch = {};
    for (const { column, oldUrl } of pairs) {
      Object.assign(patch, patchFor(next, column, oldUrl, newUrl));
      next = { ...next, ...patch };
    }
    const err = await updateRow(ownerId, ref.table, ref.id, patch);
    if (err) return { ok: false, reverted: await revert(ownerId, done) };
    done.push({ table: ref.table, id: ref.id, before: row });
  }
  return { ok: true, reverted: true };
}

async function revert(ownerId, done) {
  let all = true;
  for (const { table, id, before } of done.reverse()) {
    const patch = Object.fromEntries(imageColumns(table).map((c) => [c, before[c] ?? null]));
    if (await updateRow(ownerId, table, id, patch)) all = false;
  }
  return all;
}

// Confere no banco se alguma linha da conta ainda usa alguma das URLs (ex.: produto duplicado
// durante a otimização, com a lista de fotos antiga). Na dúvida (erro), considera usada.
async function stillReferenced(ownerId, urls) {
  for (const url of urls) {
    for (const table of ["products", "materials"]) {
      const a = await supabase.from(table).select("id").eq("owner_id", ownerId).contains("image_urls", [url]).limit(1);
      if (a.error || a.data?.length) return true;
      const b = await supabase.from(table).select("id").eq("owner_id", ownerId).eq("image_url", url).limit(1);
      if (b.error || b.data?.length) return true;
    }
    const c = await supabase.from("profiles").select("id").eq("id", ownerId).eq("logo_url", url).limit(1);
    if (c.error || c.data?.length) return true;
  }
  return false;
}

async function download(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.blob();
}

async function uploadReducedLogo(ownerId, blob) {
  const path = `${ownerId}/${LOGO_REDUCED_PREFIX}${crypto.randomUUID()}.png`;
  const bucket = supabase.storage.from(BUCKET);
  const { error } = await bucket.upload(path, blob, { contentType: "image/png", cacheControl: CACHE });
  if (error) return { url: null, error };
  return { url: bucket.getPublicUrl(path).data.publicUrl, error: null };
}

const thumbPathOf = (mainPath) => mainPath.replace(/_m\.(webp|jpg)$/, "_t.$1");

/**
 * Reduz as fotos e a logo já enviadas da conta.
 * Pode ser parado (shouldStop) e rodado de novo: fotos já otimizadas são puladas.
 * @returns {Promise<{ converted: number, failed: number, stopped: boolean,
 *   bytesBefore: number, bytesAfter: number, logoUrl?: string }>}
 *   logoUrl só vem quando a logo foi trocada pela versão reduzida.
 */
export async function optimizePhotos({ ownerId, onProgress = () => {}, shouldStop = () => false }) {
  const data = await loadAccountImages(ownerId);
  const refs = collectReferences(data);
  const inOwnFolder = (path) => !!path && path.startsWith(`${ownerId}/`);

  // Agrupa por caminho no Storage: URLs diferentes (ex.: com ?query) do mesmo arquivo são trocadas juntas,
  // assim o arquivo só é apagado quando nenhuma delas é mais usada.
  const groupByPath = (urls) => {
    const groups = new Map();
    for (const url of urls) {
      const path = storagePathFromUrl(url);
      if (!inOwnFolder(path)) continue;
      if (!groups.has(path)) groups.set(path, new Map());
    }
    for (const [url, list] of refs) {
      const path = storagePathFromUrl(url);
      if (groups.has(path)) groups.get(path).set(url, list);
    }
    return groups;
  };

  const photos = [...groupByPath(urlsToOptimize(refs))];
  const logoUrlOld = logoToOptimize(refs);
  const logo = logoUrlOld ? [...groupByPath([logoUrlOld])] : [];
  const total = photos.length + logo.length;
  const result = { converted: 0, failed: 0, stopped: false, bytesBefore: 0, bytesAfter: 0 };
  const bucket = supabase.storage.from(BUCKET);
  let done = 0;
  onProgress(done, total);

  const processOne = async (oldPath, refsByUrl, isLogo) => {
    const firstUrl = refsByUrl.keys().next().value;
    let uploaded = null; // { url, paths[] } enquanto as variantes novas ainda não estão em uso
    try {
      const blob = await download(firstUrl);
      let up;
      let size;
      if (isLogo) {
        const png = await resizeToBlob(blob, LOGO_MAX, "image/png");
        up = await uploadReducedLogo(ownerId, png);
        size = png.size;
      } else {
        const variants = await makeVariants(blob);
        up = await uploadVariants(ownerId, variants);
        size = variants.main.size + variants.thumb.size;
      }
      if (up.error || !up.url) throw up.error || new Error("Falha no envio");
      const newPath = storagePathFromUrl(up.url);
      uploaded = { url: up.url, paths: isLogo ? [newPath] : [newPath, thumbPathOf(newPath)] };

      const { ok, reverted } = await replaceInRows(ownerId, refsByUrl, up.url);
      if (!ok) {
        // Só apaga as variantes novas se nenhuma linha ficou apontando pra elas.
        if (reverted) await bucket.remove(uploaded.paths).catch(() => {});
        uploaded = null;
        result.failed++;
        return null;
      }
      // Todas as linhas gravadas: as variantes novas estão em uso e nunca mais podem ser apagadas aqui.
      uploaded = null;
      result.converted++;
      // Agora sim o arquivo antigo pode sair — se ainda há uso (ou não deu pra conferir), fica;
      // se a remoção falhar, vira órfão e a varredura de arquivos sem uso limpa depois.
      try {
        if (!(await stillReferenced(ownerId, [...refsByUrl.keys()]))) await bucket.remove([oldPath]);
      } catch {
        // mantém o arquivo antigo
      }
      result.bytesBefore += blob.size;
      result.bytesAfter += size;
      return up.url;
    } catch {
      if (uploaded) await bucket.remove(uploaded.paths).catch(() => {});
      result.failed++;
      return null;
    }
  };

  for (const [oldPath, refsByUrl] of photos) {
    if (shouldStop()) { result.stopped = true; return result; }
    await processOne(oldPath, refsByUrl, false);
    onProgress(++done, total);
  }
  for (const [oldPath, refsByUrl] of logo) {
    if (shouldStop()) { result.stopped = true; return result; }
    const newUrl = await processOne(oldPath, refsByUrl, true);
    if (newUrl) result.logoUrl = newUrl;
    onProgress(++done, total);
  }
  return result;
}

/** Arquivos da pasta da conta que nenhuma linha usa (com mais de 24 h). */
export async function listOrphans(ownerId) {
  const bucket = supabase.storage.from(BUCKET);
  const files = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await bucket.list(ownerId, { limit: PAGE, offset });
    if (error) throw error;
    files.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  // Referências recarregadas DEPOIS da listagem: um arquivo enviado e salvo nesse meio tempo aparece como usado.
  const refs = collectReferences(await loadAccountImages(ownerId));
  return findOrphans(files, ownerId, refs.keys(), new Date());
}

/** Apaga caminhos do bucket em lotes de 100. */
export async function deleteFiles(paths) {
  const bucket = supabase.storage.from(BUCKET);
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await bucket.remove(paths.slice(i, i + 100));
    if (error) return { error };
  }
  return { error: null };
}
