import React, { useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, Copy, ArrowUpDown, Upload, X, Lock, Eye, Ruler, Layers, Package, Tag } from "lucide-react";
import { Card, Button, Field, inputStyle, iconBtn, Modal, ConfirmModal, Carousel, Row, Pagination, Spinner, MaterialDetailModal, Lightbox, ViewToggle, useViewMode, DataTable, Thumb, RowActions, CostSummaryCard, MaterialDeductionBox, CatalogFields, CategoryField } from "../components/ui.jsx";
import ProductDetailModal from "../components/ProductDetailModal.jsx";
import { brl, computeProductCost } from "../pricing.js";
import { supabase } from "../supabaseClient";
import { useCatalogData, saveProduct, deleteProduct, usesOldMaterial, productLabel, materialUsage, unitsToDeduct, usageForSave, deductMaterials, syncCatalogPrices, fetchProductCategories } from "../data.js";

const MAX_IMAGES = 5;
const GRID_MIN_CARD = 270;
const GRID_GAP = 16;
const PAGE_SIZE = 20;
const SORT_OPTIONS = [
  { value: "created_at", label: "Mais recentes" },
  { value: "name", label: "Nome" },
  { value: "subtotal", label: "Custo" },
  { value: "finalPrice", label: "Preço de venda" },
  { value: "realMarginPercent", label: "Margem real" },
  { value: "stock_qty", label: "Em estoque" },
];

export default function Products({ theme, ownerId, nicheId, showToast, maxProducts, autoOpenNew, onConsumeAutoOpen }) {
  const { materials, products, settings, loading, refreshing, reload } = useCatalogData();
  const [modal, setModal] = useState(null);
  const [duplicateSource, setDuplicateSource] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewTarget, setViewTarget] = useState(null);
  const [showLimitInfo, setShowLimitInfo] = useState(false);
  const [view, setView] = useViewMode("produtos");

  useEffect(() => {
    if (autoOpenNew) { setModal({}); onConsumeAutoOpen?.(); }
  }, [autoOpenNew]);
  const atLimit = maxProducts != null && products.length >= maxProducts;
  const simpleProducts = useMemo(() => products.filter((p) => !p.is_kit), [products]);
  const [q, setQ] = useState("");
  const [sortField, setSortField] = useState("created_at");
  const [sortDir, setSortDir] = useState("desc");
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState(""); // "" = todas, "none" = sem categoria
  useEffect(() => { fetchProductCategories().then(setCategories); }, []);
  const categoryName = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c.name])), [categories]);

  // `usage` = materiais a descontar do estoque (vazio se não for descontar).
  const handleSave = async (p, usage) => {
    const { error } = await saveProduct(ownerId, nicheId, p);
    if (error) { showToast("Erro ao salvar produto.", "err"); return; }
    const { error: deductError } = await deductMaterials(usage);
    if (deductError) showToast("Produto salvo, mas deu erro ao descontar os materiais.", "err");
    else showToast(usage.length ? "Produto salvo e materiais descontados." : "Produto salvo.");
    setModal(null);
    await syncCatalogPrices();
    reload();
  };
  const handleDelete = async (id) => {
    const { error } = await deleteProduct(id);
    setDeleteTarget(null);
    if (error) {
      showToast(error.message || "Erro ao excluir.", "err");
      return;
    }
    showToast("Produto removido.");
    reload();
  };
  const handleDuplicate = async (source, variant, usage) => {
    if (atLimit) { setDuplicateSource(null); setShowLimitInfo(true); return; }
    const { id, created_at, updated_at, produced_count, sold_count, ...rest } = source;
    const { error } = await saveProduct(ownerId, nicheId, { ...rest, ...variant });
    if (error) { showToast("Erro ao duplicar produto.", "err"); return; }
    const { error: deductError } = await deductMaterials(usage);
    if (deductError) showToast("Produto duplicado, mas deu erro ao descontar os materiais.", "err");
    else showToast(usage.length ? "Produto duplicado e materiais descontados." : "Produto duplicado.");
    setDuplicateSource(null);
    await syncCatalogPrices();
    reload();
  };

  const productCosts = useMemo(
    () => (settings ? simpleProducts.map((p) => ({ product: p, calc: computeProductCost(p, materials, products, settings) })) : []),
    [simpleProducts, materials, products, settings]
  );

  const filteredSorted = useMemo(() => {
    const needle = q.toLowerCase();
    let list = productCosts.filter(({ product }) =>
      [product.name, product.color, product.main_material].some((v) => (v || "").toLowerCase().includes(needle))
      && (!categoryFilter || (categoryFilter === "none" ? !product.category_id : product.category_id === categoryFilter))
    );
    const dir = sortDir === "asc" ? 1 : -1;
    const sortValue = (row) => {
      if (sortField === "name") return productLabel(row.product);
      if (sortField === "stock_qty") return row.product.stock_qty || 0;
      if (sortField === "created_at") return new Date(row.product.created_at).getTime();
      return row.calc[sortField];
    };
    list = [...list].sort((a, b) => {
      const va = sortValue(a);
      const vb = sortValue(b);
      if (typeof va === "string") return va.localeCompare(vb) * dir;
      return ((va || 0) - (vb || 0)) * dir;
    });
    return list;
  }, [productCosts, q, sortField, sortDir, categoryFilter]);

  useEffect(() => { setPage(1); }, [q, sortField, sortDir, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filteredSorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  if (loading) return <div style={{ color: theme.textMuted, fontSize: 13.5 }}>Carregando produtos…</div>;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16, gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", flex: 1 }}>
          <input className="toolbar-field" placeholder="Buscar produto…" value={q} onChange={(e) => setQ(e.target.value)} style={{ ...inputStyle(theme), maxWidth: 220 }} />
          {categories.length > 0 && (
            <select className="toolbar-field" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} style={{ ...inputStyle(theme), maxWidth: 200 }}>
              <option value="">Todas as categorias</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="none">Sem categoria</option>
            </select>
          )}
          <div className="toolbar-field" style={{ display: "flex", gap: 8, maxWidth: 280, flex: "1 1 240px" }}>
            <select value={sortField} onChange={(e) => setSortField(e.target.value)} style={{ ...inputStyle(theme), flex: 1 }}>
              {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>Ordenar: {o.label}</option>)}
            </select>
            <button onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))} style={{ ...iconBtn(theme), width: 34, height: 34 }} title={sortDir === "asc" ? "Crescente" : "Decrescente"}>
              <ArrowUpDown size={15} />
            </button>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {refreshing && <Spinner theme={theme} />}
          <ViewToggle theme={theme} value={view} onChange={setView} />
          <Button className="products-new-btn" theme={theme} onClick={() => (atLimit ? setShowLimitInfo(true) : setModal({}))}>
            {atLimit ? <Lock size={14} /> : <Plus size={15} />} Novo produto
          </Button>
        </div>
      </div>

      {filteredSorted.length > 0 && (
        <div style={{ fontSize: 12, color: theme.textMuted, marginBottom: 10 }}>
          Mostrando {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredSorted.length)} de {filteredSorted.length} produtos
        </div>
      )}

      {view === "table" && filteredSorted.length > 0 && (
        <DataTable
          theme={theme}
          rows={paged}
          rowKey={(r) => r.product.id}
          columns={[
            { label: "", width: "44px", render: ({ product }) => <Thumb theme={theme} images={product.image_urls} /> },
            {
              label: "Produto", width: "2fr", render: ({ product }) => (
                <>
                  <span style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{productLabel(product)}</span>
                  {usesOldMaterial(product, materials) && <OldTag theme={theme} />}
                </>
              ),
            },
            { label: "Material principal", width: "1.3fr", render: ({ product }) => <span style={{ color: theme.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{product.main_material || "—"}</span> },
            { label: "Estoque", width: "80px", align: "right", render: ({ product }) => <strong>{product.stock_qty || 0}</strong> },
            { label: "Custo", width: "100px", align: "right", render: ({ calc }) => brl(calc.subtotal) },
            { label: "Preço", width: "100px", align: "right", render: ({ calc }) => <strong>{brl(calc.finalPrice)}</strong> },
            { label: "Margem", width: "70px", align: "right", render: ({ calc }) => <span style={{ color: theme.good, fontWeight: 600 }}>{calc.realMarginPercent.toFixed(0)}%</span> },
            {
              label: "Ações", width: "150px", align: "right", render: ({ product }) => (
                <RowActions theme={theme}
                  onView={() => setViewTarget(product)}
                  onEdit={() => setModal(product)}
                  onDuplicate={() => setDuplicateSource(product)}
                  onDelete={() => setDeleteTarget(product)}
                />
              ),
            },
          ]}
        />
      )}

      {view === "cards" && (
      <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${GRID_MIN_CARD}px,1fr))`, gap: GRID_GAP }}>
        {paged.map(({ product, calc }) => (
          <Card key={product.id} theme={theme} style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
            <div style={{ padding: 10, flexShrink: 0 }}>
              <Carousel theme={theme} images={product.image_urls} height={140} />
            </div>
            <div style={{ padding: "4px 14px 14px", display: "flex", flexDirection: "column", flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{productLabel(product)}</div>
                {usesOldMaterial(product, materials) && <OldTag theme={theme} />}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, color: theme.textMuted, marginBottom: 10 }}>
                {categoryName[product.category_id] && (
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}><Tag size={12} /> {categoryName[product.category_id]}</div>
                )}
                {product.main_material && (
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}><Layers size={12} /> {product.main_material}</div>
                )}
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <Package size={12} /> Em estoque: <strong style={{ color: theme.text }}>{product.stock_qty || 0} un.</strong>
                </div>
                {product.dimensions && (
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}><Ruler size={12} /> {product.dimensions}</div>
                )}
              </div>
              <Row theme={theme} label="Custo total" value={brl(calc.subtotal)} />
              <Row theme={theme} label="Preço de venda" value={brl(calc.finalPrice)} bold />
              <Row theme={theme} label="Lucro / margem real" value={`${brl(calc.profit)} · ${calc.realMarginPercent.toFixed(0)}%`} tone={calc.belowCost ? theme.danger : theme.good} />
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: "auto", paddingTop: 12 }}>
                <Button theme={theme} variant="soft" style={{ flex: 1, justifyContent: "center", height: 34 }} onClick={() => setDuplicateSource(product)}>
                  <Copy size={13} /> Duplicar
                </Button>
                <button onClick={() => setModal(product)} style={iconBtn(theme)} title="Editar"><Pencil size={14} /></button>
                <button onClick={() => setDeleteTarget(product)} style={iconBtn(theme)} title="Excluir"><Trash2 size={14} /></button>
              </div>
            </div>
          </Card>
        ))}
      </div>
      )}
      {simpleProducts.length === 0 && (
        <div style={{ textAlign: "center", padding: 40, color: theme.textMuted, fontSize: 13.5 }}>
          Nenhum produto ainda. Clique em "Novo produto" e monte a ficha técnica.
        </div>
      )}
      {simpleProducts.length > 0 && filteredSorted.length === 0 && (
        <div style={{ textAlign: "center", padding: 40, color: theme.textMuted, fontSize: 13.5 }}>
          Nenhum produto encontrado com esses filtros.
        </div>
      )}

      <Pagination theme={theme} page={currentPage} totalPages={totalPages} onChange={setPage} />

      {modal && (
        <ProductModal theme={theme} product={modal} materials={materials} products={products} settings={settings} categories={categories}
          onClose={() => setModal(null)} onSave={handleSave} />
      )}
      {duplicateSource && (
        <DuplicateModal theme={theme} source={duplicateSource} materials={materials} onClose={() => setDuplicateSource(null)} onConfirm={handleDuplicate} />
      )}
      {viewTarget && (
        <ProductDetailModal theme={theme} product={viewTarget} materials={materials} products={products} settings={settings}
          onClose={() => setViewTarget(null)} onEdit={() => { setModal(viewTarget); setViewTarget(null); }} />
      )}
      {deleteTarget && (
        <ConfirmModal
          theme={theme}
          message={`Tem certeza que quer excluir "${productLabel(deleteTarget)}"? Essa ação não pode ser desfeita.`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => handleDelete(deleteTarget.id)}
        />
      )}
      {showLimitInfo && (
        <Modal theme={theme} title="Limite do plano atingido" onClose={() => setShowLimitInfo(false)} width={380}>
          <div style={{ fontSize: 13.5, color: theme.textMuted, lineHeight: 1.6, marginBottom: 18 }}>
            Seu plano atual permite até <strong style={{ color: theme.text }}>{maxProducts}</strong> produtos cadastrados.
            Para cadastrar mais, é preciso migrar para um plano com limite maior.
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button theme={theme} onClick={() => setShowLimitInfo(false)}>Entendi</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ProductModal({ theme, product, materials, products, settings, categories, onClose, onSave }) {
  const [form, setForm] = useState({
    name: "", image_urls: [], labor_minutes: 30, notes: "", dimensions: "", is_kit: false,
    main_material: "", color: "", stock_qty: 0, show_in_catalog: false, catalog_show_price: true,
    bom: [], kitItems: [], margin_percent: settings.default_margin_percent, sale_price_override: null,
    ...product,
    is_kit: false,
  });
  const [uploading, setUploading] = useState(false);
  const [detailMaterial, setDetailMaterial] = useState(null);
  const [lightboxIdx, setLightboxIdx] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const calc = useMemo(() => computeProductCost(form, materials, products, settings), [form, materials, products, settings]);
  const [deduct, setDeduct] = useState(true);
  const deductUnits = unitsToDeduct(product, form.stock_qty);
  const usage = useMemo(() => usageForSave(product, form, materials), [product, form, materials]);
  const submit = () => form.name.trim() && onSave({ ...form, materials_deducted: true }, deduct ? usage : []);

  const uploadImages = async (fileList) => {
    const files = Array.from(fileList || []).slice(0, MAX_IMAGES - (form.image_urls || []).length);
    if (!files.length) return;
    setUploading(true);
    const { data: userData } = await supabase.auth.getUser();
    const uploaded = [];
    for (const file of files) {
      const ext = file.name.split(".").pop();
      const path = `${userData.user.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("product-images").upload(path, file);
      if (!error) {
        const { data } = supabase.storage.from("product-images").getPublicUrl(path);
        uploaded.push(data.publicUrl);
      }
    }
    set("image_urls", [...(form.image_urls || []), ...uploaded]);
    setUploading(false);
  };
  const removeImage = (idx) => set("image_urls", (form.image_urls || []).filter((_, i) => i !== idx));

  const addBomLine = () => materials.length && set("bom", [...(form.bom || []), { material_id: materials[0].id, qty: 1 }]);
  const updateBomLine = (idx, patch) => set("bom", form.bom.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  const removeBomLine = (idx) => set("bom", form.bom.filter((_, i) => i !== idx));

  return (
    <Modal theme={theme} title={product.id ? "Editar produto" : "Novo produto"} onClose={onClose} width={640}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div style={{ flex: "2 1 200px" }}>
          <Field label="Nome do produto">
            <input style={inputStyle(theme)} value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
        </div>
        <div style={{ flex: "1 1 140px" }}>
          <Field label="Tempo de produção (min)">
            <input type="number" style={inputStyle(theme)} value={form.labor_minutes} onChange={(e) => set("labor_minutes", parseFloat(e.target.value) || 0)} />
          </Field>
        </div>
        <div style={{ flex: "1 1 140px" }}>
          <Field label="Dimensões (opcional)" hint="Ex: 30x20x10 cm">
            <input style={inputStyle(theme)} value={form.dimensions || ""} onChange={(e) => set("dimensions", e.target.value)} />
          </Field>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div style={{ flex: "2 1 200px" }}>
          <Field label="Material principal">
            <input style={inputStyle(theme)} value={form.main_material || ""} onChange={(e) => set("main_material", e.target.value)} placeholder="Ex: Courvin jacaré" />
          </Field>
        </div>
        <div style={{ flex: "1 1 140px" }}>
          <Field label="Cor">
            <input style={inputStyle(theme)} value={form.color || ""} onChange={(e) => set("color", e.target.value)} placeholder="Ex: Preto" />
          </Field>
        </div>
        <div style={{ flex: "1 1 140px" }}>
          <Field label="Quantidade em estoque">
            <input type="number" min={0} style={inputStyle(theme)} value={form.stock_qty ?? 0} onChange={(e) => set("stock_qty", Math.max(0, parseFloat(e.target.value) || 0))} />
          </Field>
        </div>
        <div style={{ flex: "1 1 140px" }}>
          <CategoryField theme={theme} categories={categories} value={form.category_id} onChange={(v) => set("category_id", v)} />
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 5, opacity: 0.75 }}>
          Fotos do produto ({(form.image_urls || []).length}/{MAX_IMAGES})
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(form.image_urls || []).map((url, idx) => (
            <div key={idx} style={{ position: "relative", width: 64, height: 64, borderRadius: 8, overflow: "hidden", border: `1px solid ${theme.border}` }}>
              <img src={url} alt="" onClick={() => setLightboxIdx(idx)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", cursor: "zoom-in" }} />
              <button onClick={() => removeImage(idx)} style={{ position: "absolute", top: 2, right: 2, width: 18, height: 18, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.6)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 0 }}>
                <X size={11} />
              </button>
            </div>
          ))}
          {(form.image_urls || []).length < MAX_IMAGES && (
            <label style={{ width: 64, height: 64, borderRadius: 8, border: `1.5px dashed ${theme.border}`, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: theme.textMuted, flexShrink: 0 }}>
              {uploading ? <span style={{ fontSize: 10 }}>...</span> : <Upload size={17} />}
              <input type="file" accept="image/*" multiple disabled={uploading} onChange={(e) => uploadImages(e.target.files)} style={{ display: "none" }} />
            </label>
          )}
        </div>
        <div style={{ fontSize: 11, opacity: 0.55, marginTop: 3 }}>A primeira foto aparece como capa na listagem.</div>
      </div>

      <div style={{ fontSize: 12.5, fontWeight: 700, textTransform: "uppercase", opacity: 0.6, margin: "0 0 8px" }}>Ficha técnica (materiais usados)</div>
      {(form.bom || []).length > 0 && (
        <div style={{ display: "flex", gap: 6, marginBottom: 4, alignItems: "center" }}>
          <div style={{ flex: 2, fontSize: 12, fontWeight: 600, opacity: 0.6 }}>Material</div>
          <div style={{ flex: 1, fontSize: 12, fontWeight: 600, opacity: 0.6 }}>Quantidade</div>
          <div style={{ width: 30, fontSize: 12, fontWeight: 600, opacity: 0.6 }}>Unidade</div>
          <div style={{ width: 66 }} />
          <div style={{ width: 34 }} />
          <div style={{ width: 34 }} />
        </div>
      )}
      {(form.bom || []).map((line, idx) => {
        const mat = materials.find((m) => m.id === line.material_id);
        return (
          <div key={idx} style={{ display: "flex", gap: 6, marginBottom: 8, alignItems: "center" }}>
            <select style={{ ...inputStyle(theme), flex: 2 }} value={line.material_id} onChange={(e) => updateBomLine(idx, { material_id: e.target.value })}>
              {materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <input type="number" step="0.01" style={{ ...inputStyle(theme), flex: 1 }} value={line.qty} onChange={(e) => updateBomLine(idx, { qty: parseFloat(e.target.value) || 0 })} />
            <span style={{ fontSize: 12, color: theme.textMuted, width: 30 }}>{mat?.unit}</span>
            <span style={{ fontSize: 12.5, width: 66, textAlign: "right" }}>{brl((mat?.price || 0) * line.qty * (1 + (mat?.waste_percent || 0) / 100))}</span>
            <button onClick={() => mat && setDetailMaterial(mat)} disabled={!mat} style={iconBtn(theme)} title="Ver detalhes do material"><Eye size={13} /></button>
            <button onClick={() => removeBomLine(idx)} style={iconBtn(theme)}><Trash2 size={13} /></button>
          </div>
        );
      })}
      <Button theme={theme} variant="ghost" onClick={addBomLine} style={{ marginBottom: 16 }}><Plus size={13} /> Adicionar material</Button>

      <MaterialDeductionBox theme={theme} usage={usage} units={deductUnits} checked={deduct} onChange={setDeduct} hasMaterials={(form.bom || []).length > 0} stock={form.stock_qty} />
      <CatalogFields theme={theme} form={form} set={set} />

      <Field
        label="Preço de venda manual (opcional)"
        hint={`Se preenchido, é esse o preço que vale. Sugerido pela plataforma: ${brl(calc.roundedPrice)}.`}
      >
        <input type="number" step="0.01" style={{ ...inputStyle(theme), maxWidth: 220 }} value={form.sale_price_override ?? ""} onChange={(e) => set("sale_price_override", e.target.value === "" ? null : parseFloat(e.target.value))} />
      </Field>

      <CostSummaryCard theme={theme} calc={calc} form={form} set={set} settings={settings} />

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <Button theme={theme} variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button theme={theme} onClick={submit}>Salvar produto</Button>
      </div>

      {detailMaterial && <MaterialDetailModal theme={theme} material={detailMaterial} onClose={() => setDetailMaterial(null)} />}
      {lightboxIdx != null && (
        <Lightbox images={form.image_urls || []} index={lightboxIdx} onChangeIndex={setLightboxIdx} onClose={() => setLightboxIdx(null)} />
      )}
    </Modal>
  );
}

function OldTag({ theme }) {
  return (
    <span title="A ficha técnica usa material antigo (sem estoque real)" style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 5, background: theme.surfaceAlt, color: theme.textMuted, whiteSpace: "nowrap", flexShrink: 0 }}>
      FICHA ANTIGA
    </span>
  );
}

function DuplicateModal({ theme, source, materials, onClose, onConfirm }) {
  const [color, setColor] = useState("");
  const [stockQty, setStockQty] = useState(0);
  const [mainMaterial, setMainMaterial] = useState(source.main_material || "");
  const [deduct, setDeduct] = useState(true);
  const [saving, setSaving] = useState(false);
  const usage = useMemo(() => materialUsage(source, stockQty, materials), [source, stockQty, materials]);

  const submit = async () => {
    setSaving(true);
    await onConfirm(source, { color: color.trim(), stock_qty: stockQty, main_material: mainMaterial.trim(), materials_deducted: true }, deduct ? usage : []);
    setSaving(false);
  };

  return (
    <Modal theme={theme} title={`Duplicar — ${productLabel(source)}`} onClose={onClose} width={400}>
      <div style={{ fontSize: 12.5, color: theme.textMuted, marginBottom: 14, lineHeight: 1.5 }}>
        Cria uma cópia com a mesma ficha técnica, fotos e preço. Só defina o que muda nessa variação.
      </div>
      <Field label="Cor">
        <input autoFocus style={inputStyle(theme)} value={color} onChange={(e) => setColor(e.target.value)} placeholder="Ex: Caramelo" />
      </Field>
      <Field label="Material principal">
        <input style={inputStyle(theme)} value={mainMaterial} onChange={(e) => setMainMaterial(e.target.value)} />
      </Field>
      <Field label="Quantidade em estoque">
        <input type="number" min={0} style={inputStyle(theme)} value={stockQty} onChange={(e) => setStockQty(Math.max(0, parseFloat(e.target.value) || 0))} />
      </Field>
      <MaterialDeductionBox theme={theme} usage={usage} units={stockQty} checked={deduct} onChange={setDeduct} hasMaterials={(source.bom || []).length > 0} stock={stockQty} />
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
        <Button theme={theme} variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button theme={theme} onClick={submit} disabled={saving}><Copy size={14} /> {saving ? "Duplicando…" : "Duplicar"}</Button>
      </div>
    </Modal>
  );
}
