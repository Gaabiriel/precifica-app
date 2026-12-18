import { describe, it, expect, vi } from "vitest";

vi.mock("./supabaseClient", () => ({ supabase: {} }));

import { isOptimizedUrl, thumbUrl, storagePathFromUrl, variantPaths } from "./images";

const U = "https://x.supabase.co/storage/v1/object/public/product-images/";

describe("isOptimizedUrl", () => {
  it("reconhece _m.webp e _m.jpg", () => {
    expect(isOptimizedUrl(U + "o/a_m.webp")).toBe(true);
    expect(isOptimizedUrl(U + "o/a_m.jpg?t=1")).toBe(true);
  });
  it("rejeita outras", () => {
    expect(isOptimizedUrl(U + "o/a.jpg")).toBe(false);
    expect(isOptimizedUrl(null)).toBe(false);
  });
});

describe("thumbUrl", () => {
  it("troca _m por _t", () => {
    expect(thumbUrl(U + "o/a_m.webp")).toBe(U + "o/a_t.webp");
    expect(thumbUrl(U + "o/a_m.jpg?v=2")).toBe(U + "o/a_t.jpg?v=2");
  });
  it("devolve inalterada quando não é otimizada", () => {
    expect(thumbUrl(U + "o/foto_m.png")).toBe(U + "o/foto_m.png");
    expect(thumbUrl(U + "o/a.jpeg")).toBe(U + "o/a.jpeg");
    expect(thumbUrl(null)).toBe(null);
  });
});

describe("storagePathFromUrl", () => {
  it("extrai e decodifica o caminho", () => {
    expect(storagePathFromUrl(U + "o/a%20b.jpg?x=1")).toBe("o/a b.jpg");
  });
  it("ignora URLs de fora do bucket", () => {
    expect(storagePathFromUrl("https://outro.com/a.jpg")).toBe(null);
    expect(
      storagePathFromUrl("https://x.supabase.co/storage/v1/object/public/outro-bucket/o/a.jpg")
    ).toBe(null);
    expect(storagePathFromUrl(null)).toBe(null);
  });
});

describe("variantPaths", () => {
  it("monta os caminhos", () => {
    expect(variantPaths("o", "id", "webp")).toEqual({ main: "o/id_m.webp", thumb: "o/id_t.webp" });
  });
});
