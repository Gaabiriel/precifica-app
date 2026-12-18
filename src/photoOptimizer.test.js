import { describe, it, expect, vi, beforeEach } from "vitest";

// Supabase falso em memória: tabelas + bucket, com o encadeamento usado pelo otimizador.
const fake = vi.hoisted(() => {
  const BASE = "https://x.supabase.co/storage/v1/object/public/product-images/";
  // maxRows: limite de linhas por resposta do servidor (como o max-rows do PostgREST); null = sem limite.
  // listedFiles: o que bucket.list devolve (objetos com name/created_at/metadata).
  const state = { tables: {}, files: new Set(), failUpdate: null, removed: [], maxRows: null, rangeCalls: 0, listedFiles: [] };
  const match = (row, filters) => filters.every((f) => f(row));
  function query(table) {
    const filters = [];
    let op = "select";
    let patch = null;
    let mode = "many";
    let range = null;
    const q = {
      select() { return q; },
      order() { return q; },
      limit() { return q; },
      range(from, to) { state.rangeCalls++; range = [from, to]; return q; },
      eq(col, val) { filters.push((r) => r[col] === val); return q; },
      contains(col, vals) { filters.push((r) => vals.every((v) => (r[col] || []).includes(v))); return q; },
      update(p) { op = "update"; patch = p; return q; },
      single() { mode = "one"; return q; },
      maybeSingle() { mode = "one"; return q; },
      then(resolve, reject) {
        try {
          const rows = state.tables[table].filter((r) => match(r, filters));
          if (op === "update") {
            if (state.failUpdate && state.failUpdate(table, rows, patch)) return resolve({ data: null, error: { message: "falhou" } });
            rows.forEach((r) => Object.assign(r, structuredClone(patch)));
          }
          let data = structuredClone(rows);
          if (range) {
            data = data.slice(range[0], range[1] + 1);
            if (state.maxRows != null) data = data.slice(0, state.maxRows);
          }
          resolve({ data: mode === "one" ? data[0] ?? null : data, error: null });
        } catch (e) { reject(e); }
      },
    };
    return q;
  }
  const bucket = {
    async upload(path) { state.files.add(path); return { error: null }; },
    async remove(paths) { paths.forEach((p) => { state.files.delete(p); state.removed.push(p); }); return { error: null }; },
    getPublicUrl(path) { return { data: { publicUrl: BASE + path } }; },
    async list(_folder, { limit, offset }) { return { data: state.listedFiles.slice(offset, offset + limit), error: null }; },
  };
  const supabase = { from: query, storage: { from: () => bucket } };
  return { state, supabase };
});

vi.mock("./supabaseClient", () => ({ supabase: fake.supabase }));
vi.mock("./images", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    makeVariants: vi.fn(async () => ({ main: new Blob(["mm"]), thumb: new Blob(["t"]), ext: "webp" })),
    resizeToBlob: vi.fn(async () => new Blob(["png"], { type: "image/png" })),
  };
});

import { collectReferences, urlsToOptimize, logoToOptimize, patchFor, findOrphans, optimizePhotos, listOrphans, loadAccountImages } from "./photoOptimizer";

const U = "https://x.supabase.co/storage/v1/object/public/product-images/";

const sample = () => ({
  products: [
    { id: "p1", image_urls: [U + "o/a.jpg"], image_url: U + "o/a.jpg" },
    { id: "p2", image_urls: [U + "o/a.jpg"] },
  ],
  materials: [{ id: "m1", image_urls: [], image_url: null }],
  profile: { id: "o", logo_url: U + "o/logo-1.png" },
});

describe("collectReferences", () => {
  it("junta todas as referências por URL, ignorando vazios", () => {
    const refs = collectReferences(sample());
    expect([...refs.keys()].sort()).toEqual([U + "o/a.jpg", U + "o/logo-1.png"].sort());
    expect(refs.get(U + "o/a.jpg")).toEqual([
      { table: "products", id: "p1", column: "image_urls" },
      { table: "products", id: "p1", column: "image_url" },
      { table: "products", id: "p2", column: "image_urls" },
    ]);
    expect(refs.get(U + "o/logo-1.png")).toEqual([{ table: "profiles", id: "o", column: "logo_url" }]);
  });

  it("aceita perfil ausente", () => {
    const refs = collectReferences({ products: [], materials: [], profile: null });
    expect(refs.size).toBe(0);
  });
});

describe("urlsToOptimize", () => {
  it("só URLs do bucket, não otimizadas e que não são a logo", () => {
    const refs = collectReferences(sample());
    refs.set(U + "o/b_m.webp", [{ table: "products", id: "p3", column: "image_urls" }]);
    refs.set("https://externo.com/c.jpg", [{ table: "products", id: "p4", column: "image_urls" }]);
    expect(urlsToOptimize(refs)).toEqual([U + "o/a.jpg"]);
  });
});

describe("logoToOptimize", () => {
  it("devolve a logo ainda não reduzida", () => {
    const refs = collectReferences(sample());
    expect(logoToOptimize(refs)).toBe(U + "o/logo-1.png");
  });
  it("ignora logo já reduzida", () => {
    const refs = collectReferences({ ...sample(), profile: { id: "o", logo_url: U + "o/logo-r-2.png" } });
    expect(logoToOptimize(refs)).toBe(null);
  });
  it("ignora logo fora do bucket ou sem logo", () => {
    expect(logoToOptimize(collectReferences({ ...sample(), profile: { id: "o", logo_url: "https://externo.com/l.png" } }))).toBe(null);
    expect(logoToOptimize(collectReferences({ ...sample(), profile: { id: "o", logo_url: null } }))).toBe(null);
  });
});

describe("patchFor", () => {
  it("troca toda ocorrência no array", () => {
    expect(patchFor({ image_urls: ["A", "B", "A"] }, "image_urls", "A", "N")).toEqual({ image_urls: ["N", "B", "N"] });
  });
  it("troca coluna simples", () => {
    expect(patchFor({ image_url: "A" }, "image_url", "A", "N")).toEqual({ image_url: "N" });
  });
});

describe("findOrphans", () => {
  it("lista só arquivos sem referência e com mais de 24 h", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    const old = "2026-12-01T00:00:00Z";
    const files = [
      { name: "a.jpg", created_at: old, metadata: { size: 1 } },
      { name: "b.jpg", created_at: "2026-12-10T00:00:00Z", metadata: { size: 100 } },
      { name: "c.jpg", created_at: "2026-12-17T06:00:00Z", metadata: { size: 7 } },
      { name: "d_m.webp", created_at: old, metadata: { size: 3 } },
      { name: "d_t.webp", created_at: old, metadata: { size: 2 } },
      { name: "e_t.webp", created_at: old, metadata: { size: 5 } },
      { name: "pasta", id: null },
    ];
    const referenced = [U + "o/a.jpg", U + "o/d_m.webp"];
    expect(findOrphans(files, "o", referenced, now)).toEqual([
      { path: "o/b.jpg", size: 100 },
      { path: "o/e_t.webp", size: 5 },
    ]);
  });
});

describe("optimizePhotos", () => {
  const A = U + "o/a.jpg";
  const ext = "https://externo.com/c.jpg";

  beforeEach(() => {
    fake.state.tables = {
      products: [
        { id: "p1", owner_id: "o", image_urls: [A, ext], image_url: A },
        { id: "p2", owner_id: "o", image_urls: [A], image_url: null, deleted_at: "2026-01-01" },
        { id: "x1", owner_id: "outro", image_urls: [U + "outro/z.jpg"], image_url: null },
      ],
      materials: [{ id: "m1", owner_id: "o", image_urls: [U + "o/b_m.webp"], image_url: null }],
      profiles: [{ id: "o", logo_url: U + "o/logo-1.png" }],
    };
    fake.state.files = new Set(["o/a.jpg", "o/b_m.webp", "o/b_t.webp", "o/logo-1.png", "outro/z.jpg"]);
    fake.state.failUpdate = null;
    fake.state.removed = [];
    fake.state.maxRows = null;
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, blob: async () => new Blob(["x".repeat(1000)]) })));
  });

  it("troca a URL em todas as linhas e só então apaga a original; troca a logo", async () => {
    const progress = [];
    const res = await optimizePhotos({ ownerId: "o", onProgress: (d, t) => progress.push([d, t]) });
    expect(res).toMatchObject({ converted: 2, failed: 0, stopped: false });
    const [p1, p2] = fake.state.tables.products;
    const newA = p1.image_urls[0];
    expect(newA).toMatch(/\/o\/[0-9a-f-]+_m\.webp$/);
    expect(p1.image_urls[1]).toBe(ext);
    expect(p1.image_url).toBe(newA);
    expect(p2.image_urls).toEqual([newA]);
    expect(fake.state.files.has("o/a.jpg")).toBe(false);
    expect(fake.state.files.has("outro/z.jpg")).toBe(true);
    expect(fake.state.tables.products[2].image_urls).toEqual([U + "outro/z.jpg"]);
    const logo = fake.state.tables.profiles[0].logo_url;
    expect(logo).toMatch(/\/o\/logo-r-[0-9a-f-]+\.png$/);
    expect(res.logoUrl).toBe(logo);
    expect(fake.state.files.has("o/logo-1.png")).toBe(false);
    expect(progress.at(-1)).toEqual([2, 2]);
  });

  it("falha ao gravar uma das linhas: desfaz, apaga as variantes novas e mantém a original", async () => {
    fake.state.failUpdate = (table, rows) => table === "products" && rows[0]?.id === "p2";
    const res = await optimizePhotos({ ownerId: "o" });
    expect(res.failed).toBe(1);
    const [p1, p2] = fake.state.tables.products;
    expect(p1.image_urls).toEqual([A, ext]);
    expect(p1.image_url).toBe(A);
    expect(p2.image_urls).toEqual([A]);
    expect(fake.state.files.has("o/a.jpg")).toBe(true);
    expect([...fake.state.files].filter((f) => /_[mt]\.webp$/.test(f)).sort()).toEqual(["o/b_m.webp", "o/b_t.webp"]);
  });

  it("parar antes de começar não altera nada", async () => {
    const res = await optimizePhotos({ ownerId: "o", shouldStop: () => true });
    expect(res).toMatchObject({ converted: 0, stopped: true });
    expect(fake.state.removed).toEqual([]);
  });
});

describe("paginação com limite do servidor (max-rows menor que a página)", () => {
  const old = "2026-01-01T00:00:00Z";

  beforeEach(() => {
    const prods = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, owner_id: "o", image_urls: [U + `o/f${i}.jpg`], image_url: null }));
    fake.state.tables = {
      products: prods,
      materials: [
        { id: "m0", owner_id: "o", image_urls: [U + "o/g0.jpg"], image_url: null },
        { id: "m1", owner_id: "o", image_urls: [], image_url: U + "o/g1.jpg" },
        { id: "m2", owner_id: "o", image_urls: [U + "o/g2.jpg"], image_url: null },
      ],
      profiles: [{ id: "o", logo_url: null }],
    };
    fake.state.maxRows = 2; // o servidor devolve no máximo 2 linhas por pedido
    fake.state.rangeCalls = 0;
    fake.state.listedFiles = [
      ...[0, 1, 2, 3, 4].map((i) => ({ name: `f${i}.jpg`, created_at: old, metadata: { size: 10 } })),
      ...[0, 1, 2].map((i) => ({ name: `g${i}.jpg`, created_at: old, metadata: { size: 10 } })),
      { name: "sobra.jpg", created_at: old, metadata: { size: 42 } },
    ];
  });

  it("carrega todas as linhas pedindo páginas até vir uma vazia", async () => {
    const res = await loadAccountImages("o");
    expect(res.products.map((r) => r.id)).toEqual(["p0", "p1", "p2", "p3", "p4"]);
    expect(res.materials.map((r) => r.id)).toEqual(["m0", "m1", "m2"]);
    expect(fake.state.rangeCalls).toBe(4 + 3); // 3 páginas + 1 vazia; 2 páginas + 1 vazia
  });

  it("listOrphans não acusa como sobra as fotos de linhas além da primeira página", async () => {
    expect(await listOrphans("o")).toEqual([{ path: "o/sobra.jpg", size: 42 }]);
  });
});
