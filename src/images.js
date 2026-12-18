import { supabase } from "./supabaseClient";

export const BUCKET = "product-images";
export const MAIN_MAX = 1600;
export const THUMB_MAX = 480;
export const LOGO_MAX = 512;

const MAIN_QUALITY = 0.82;
const THUMB_QUALITY = 0.75;
const CACHE = "31536000";
const PUBLIC_MARK = "/storage/v1/object/public/" + BUCKET + "/";

const stripQuery = (url) => String(url).split(/[?#]/)[0];

export function isOptimizedUrl(url) {
  if (!url) return false;
  return /_m\.(webp|jpg)$/.test(stripQuery(url));
}

export function thumbUrl(url) {
  if (!url) return url ?? null;
  if (!isOptimizedUrl(url)) return url;
  return String(url).replace(/_m\.(webp|jpg)(?=[?#]|$)/, "_t.$1");
}

export function storagePathFromUrl(url) {
  if (!url) return null;
  const clean = stripQuery(url);
  const i = clean.indexOf(PUBLIC_MARK);
  if (i < 0) return null;
  const rest = clean.slice(i + PUBLIC_MARK.length);
  if (!rest) return null;
  try {
    return decodeURIComponent(rest);
  } catch {
    return rest;
  }
}

export function variantPaths(ownerId, id, ext) {
  return { main: `${ownerId}/${id}_m.${ext}`, thumb: `${ownerId}/${id}_t.${ext}` };
}

// ---- Browser-only helpers (canvas / image decoding) ----

async function decode(source) {
  if (typeof createImageBitmap === "function") {
    try {
      // from-image: aplica a orientação EXIF (foto de celular não sai deitada).
      const bmp = await createImageBitmap(source, { imageOrientation: "from-image" });
      return { img: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close?.() };
    } catch {
      // fall through to <img>
    }
  }
  const url = URL.createObjectURL(source);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Não foi possível ler a imagem"));
      el.src = url;
    });
    return { img, w: img.naturalWidth, h: img.naturalHeight, done: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function resizeToBlob(source, maxSide, type, quality) {
  const { img, w, h, done } = await decode(source);
  try {
    if (!w || !h) throw new Error("Imagem inválida");
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (type === "image/jpeg") {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, cw, ch);
    }
    ctx.drawImage(img, 0, 0, cw, ch);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    if (!blob) throw new Error("Não foi possível gerar a imagem");
    return blob;
  } finally {
    done();
  }
}

export async function makeVariants(file) {
  let ext = "webp";
  let type = "image/webp";
  let main = await resizeToBlob(file, MAIN_MAX, type, MAIN_QUALITY);
  let thumb = await resizeToBlob(file, THUMB_MAX, type, THUMB_QUALITY);
  if (main.type !== type || thumb.type !== type) {
    ext = "jpg";
    type = "image/jpeg";
    main = await resizeToBlob(file, MAIN_MAX, type, MAIN_QUALITY);
    thumb = await resizeToBlob(file, THUMB_MAX, type, THUMB_QUALITY);
  }
  return { main, thumb, ext };
}

// ---- Storage ----

export async function uploadVariants(ownerId, variants) {
  const { main, thumb, ext } = variants;
  const type = ext === "webp" ? "image/webp" : "image/jpeg";
  const paths = variantPaths(ownerId, crypto.randomUUID(), ext);
  const bucket = supabase.storage.from(BUCKET);
  const opts = { contentType: type, cacheControl: CACHE };

  const up = await bucket.upload(paths.main, main, opts);
  if (up.error) return { url: null, error: up.error };

  const upThumb = await bucket.upload(paths.thumb, thumb, opts);
  if (upThumb.error) {
    await bucket.remove([paths.main]);
    return { url: null, error: upThumb.error };
  }

  const { data } = bucket.getPublicUrl(paths.main);
  return { url: data.publicUrl, error: null };
}

async function uploadOriginal(ownerId, file, prefix = "") {
  const ext = (file.name?.split(".").pop() || "jpg").toLowerCase();
  const path = `${ownerId}/${prefix}${crypto.randomUUID()}.${ext}`;
  const bucket = supabase.storage.from(BUCKET);
  const { error } = await bucket.upload(path, file, { cacheControl: CACHE });
  if (error) return { url: null, error };
  const { data } = bucket.getPublicUrl(path);
  return { url: data.publicUrl, error: null };
}

export async function uploadImage(ownerId, file) {
  let variants;
  try {
    variants = await makeVariants(file);
  } catch {
    return uploadOriginal(ownerId, file);
  }
  return uploadVariants(ownerId, variants);
}

export async function uploadLogo(ownerId, file) {
  let blob;
  try {
    blob = await resizeToBlob(file, LOGO_MAX, "image/png");
  } catch {
    return uploadOriginal(ownerId, file, "logo-");
  }
  const path = `${ownerId}/logo-r-${crypto.randomUUID()}.png`;
  const bucket = supabase.storage.from(BUCKET);
  const { error } = await bucket.upload(path, blob, { contentType: "image/png", cacheControl: CACHE });
  if (error) return { url: null, error };
  const { data } = bucket.getPublicUrl(path);
  return { url: data.publicUrl, error: null };
}
