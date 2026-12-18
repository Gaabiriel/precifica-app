import { describe, it, expect, vi, beforeEach } from "vitest";

// Falso controlável do supabase: cada from(table) devolve um builder encadeável
// cujo await resolve { data, error } configurado em fake.results["tabela.operacao"].
const fake = vi.hoisted(() => ({ results: {}, calls: [] }));
vi.mock("./supabaseClient", () => ({
  supabase: {
    from(table) {
      let op = null;
      const builder = {
        update: () => ((op = "update"), builder),
        insert: () => ((op = "insert"), builder),
        delete: () => ((op = "delete"), builder),
        select: () => builder,
        eq: () => builder,
        single: () => builder,
        then(resolve, reject) {
          fake.calls.push(`${table}.${op}`);
          const r = fake.results[`${table}.${op}`] ?? { data: { id: "novo" }, error: null };
          return Promise.resolve(r).then(resolve, reject);
        },
      };
      return builder;
    },
  },
}));
import * as data from "./data.js";

beforeEach(() => {
  fake.results = {};
  fake.calls = [];
});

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

describe("saveProduct", () => {
  const prod = { id: "p", name: "X", bom: [{ material_id: "m", qty: 1 }], kitItems: [{ item_product_id: "i", qty: 1 }] };

  it("devolve o erro se gravar a ficha falhar", async () => {
    fake.results["product_materials.insert"] = { error: { message: "x" } };
    expect(await data.saveProduct("o", "n", prod)).toEqual({ error: { message: "x" } });
  });
  it("devolve o erro se apagar os itens do kit falhar e não insere o kit", async () => {
    fake.results["product_kit_items.delete"] = { error: { message: "k" } };
    expect(await data.saveProduct("o", "n", prod)).toEqual({ error: { message: "k" } });
    expect(fake.calls).not.toContain("product_kit_items.insert");
  });
  it("devolve o erro se apagar a ficha falhar", async () => {
    fake.results["product_materials.delete"] = { error: { message: "d" } };
    expect(await data.saveProduct("o", "n", prod)).toEqual({ error: { message: "d" } });
  });
  it("devolve o erro se gravar os itens do kit falhar", async () => {
    fake.results["product_kit_items.insert"] = { error: { message: "ki" } };
    expect(await data.saveProduct("o", "n", prod)).toEqual({ error: { message: "ki" } });
  });
  it("tudo certo devolve error null", async () => {
    expect(await data.saveProduct("o", "n", prod)).toEqual({ error: null });
  });
});

it("regra atual (unitsToDeduct): ficha trocada com mesma quantidade dá zero", () => {
  expect(data.unitsToDeduct(saved, 2)).toBe(0);
});
