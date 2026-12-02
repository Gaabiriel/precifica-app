import { describe, it, expect, vi } from "vitest";
vi.mock("./supabaseClient", () => ({ supabase: {} }));
import * as data from "./data.js";

const materials = [
  { id: "caramelo", name: "Corino caramelo", stock: 5 },
  { id: "pink", name: "Corino pink", stock: 2 },
  { id: "antigo", name: "Antigo", stock: 0, is_old_material: true },
];
const bom = (material_id, qty) => ({ material_id, qty });
const saved = { id: "p", stock_qty: 2, materials_deducted: true, bom: [bom("caramelo", 0.5)] };
const run = (original, form) =>
  Object.fromEntries(data.usageForSave(original, { ...original, ...form }, materials).map((u) => [u.material.id, u.qty]));

describe("usageForSave", () => {
  it("produto novo desconta o estoque inteiro", () => {
    expect(run({}, { stock_qty: 2, bom: [bom("pink", 0.5)] })).toEqual({ pink: 1 });
  });
  it("salvar sem mudar nada não desconta de novo", () => expect(run(saved, {})).toEqual({}));
  it("aumentar o estoque desconta só o aumento", () => expect(run(saved, { stock_qty: 3 })).toEqual({ caramelo: 0.5 }));
  it("diminuir o estoque não devolve material", () => expect(run(saved, { stock_qty: 1 })).toEqual({}));
  it("ficha preenchida depois do estoque desconta", () => {
    expect(run({ ...saved, bom: [] }, { bom: [bom("pink", 0.5)] })).toEqual({ pink: 1 });
  });
  it("trocar o material desconta o novo e devolve o antigo", () => {
    expect(run(saved, { bom: [bom("pink", 0.5)] })).toEqual({ pink: 1, caramelo: -1 });
  });
  it("trocar o material e aumentar o estoque junto", () => {
    expect(run(saved, { stock_qty: 3, bom: [bom("pink", 0.5)] })).toEqual({ pink: 1.5, caramelo: -1 });
  });
  it("produto que nunca descontou desconta o estoque inteiro, sem devolver nada", () => {
    expect(run({ ...saved, materials_deducted: false }, { bom: [bom("pink", 0.5)] })).toEqual({ pink: 1 });
  });
  it("material antigo fica de fora", () => expect(run({}, { stock_qty: 1, bom: [bom("antigo", 1), bom("pink", 1)] })).toEqual({ pink: 1 }));
  it("material que já era da ficha com outra linha é somado", () => {
    expect(run(saved, { bom: [bom("caramelo", 0.5), bom("caramelo", 0.25)] })).toEqual({ caramelo: 0.5 });
  });
});

it("regra atual (unitsToDeduct): ficha trocada com mesma quantidade dá zero", () => {
  expect(data.unitsToDeduct(saved, 2)).toBe(0);
});
