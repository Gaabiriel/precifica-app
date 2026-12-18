import React, { useCallback, useEffect, useRef, useState } from "react";
import { Save, Upload, X, Plus, Pencil, Trash2, Tag, Store, Copy, ExternalLink, FileText, Images, Search, Square } from "lucide-react";
import { Card, Button, Field, inputStyle, iconBtn, Modal, ConfirmModal, ActionsMenu, Spinner } from "../components/ui.jsx";
import {
  fetchSettings, saveSettingsRow, updateProfileLogo, fetchCategories, saveCategory, deleteCategory,
  fetchProductCategories, saveProductCategory, deleteProductCategory,
  syncCatalogPrices, catalogUrl, slugify, normalizeWhatsapp,
} from "../data.js";
import { uploadLogo as uploadLogoFile } from "../images.js";
import { optimizePhotos, listOrphans, deleteFiles } from "../photoOptimizer.js";
import { QUOTE_TEXT_SUGGESTIONS, DEFAULT_THANKS } from "../quotePdf.js";

export default function SettingsPage({ theme, ownerId, nicheId, showToast, logoUrl, onLogoChange, storeName }) {
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    fetchSettings().then((st) => {
      setSettings(st);
      setForm(st);
      setLoading(false);
    });
  }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (form.catalog_enabled && (!form.catalog_slug || !form.catalog_whatsapp)) {
      showToast("Pra ligar o catálogo, preencha o endereço e o WhatsApp.", "err");
      return;
    }
    const { error } = await saveSettingsRow(ownerId, form);
    if (error) {
      showToast(error.code === "23505" ? "Esse endereço de catálogo já está em uso. Escolha outro." : "Erro ao salvar configurações.", "err");
      return;
    }
    setSettings(form);
    showToast("Configurações salvas.");
    syncCatalogPrices();
  };

  const uploadLogo = async (fileList) => {
    const file = fileList?.[0];
    if (!file) return;
    setUploadingLogo(true);
    const { url, error: uploadError } = await uploadLogoFile(ownerId, file);
    if (uploadError || !url) { showToast("Erro ao enviar a logo.", "err"); setUploadingLogo(false); return; }
    const { error } = await updateProfileLogo(ownerId, url);
    setUploadingLogo(false);
    if (error) { showToast("Erro ao salvar a logo.", "err"); return; }
    onLogoChange(url);
    showToast("Logo atualizada.");
  };

  const removeLogo = async () => {
    const { error } = await updateProfileLogo(ownerId, null);
    if (error) { showToast("Erro ao remover a logo.", "err"); return; }
    onLogoChange(null);
    showToast("Logo removida.");
  };

  if (loading || !form) return <div style={{ color: theme.textMuted, fontSize: 13.5 }}>Carregando configurações…</div>;

  const dirty = JSON.stringify(form) !== JSON.stringify(settings);

  return (
    <div>
      <Card theme={theme} style={{ padding: 24, marginBottom: 20 }}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Logo do negócio</div>
        <div style={{ fontSize: 12.5, color: theme.textMuted, marginBottom: 16 }}>Aparece na barra lateral e como ícone da aba do navegador, só pra sua conta.</div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 96, height: 96, borderRadius: 10, border: `1px solid ${theme.border}`, background: theme.surfaceAlt, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
            {logoUrl ? <img src={logoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <span style={{ fontSize: 11, color: theme.textMuted }}>Sem logo</span>}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 8, fontSize: 13.5, fontWeight: 700, cursor: "pointer", border: `1px solid ${theme.border}`, color: theme.text }}>
              {uploadingLogo ? <Spinner theme={theme} /> : <Upload size={14} />} {logoUrl ? "Trocar logo" : "Enviar logo"}
              <input type="file" accept="image/*" disabled={uploadingLogo} onChange={(e) => uploadLogo(e.target.files)} style={{ display: "none" }} />
            </label>
            {logoUrl && (
              <Button theme={theme} variant="ghost" onClick={removeLogo}><X size={14} /> Remover</Button>
            )}
          </div>
        </div>
      </Card>

      <Card theme={theme} style={{ padding: 24 }}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Parâmetros de precificação</div>
        <div style={{ fontSize: 12.5, color: theme.textMuted, marginBottom: 20 }}>Esses valores entram automaticamente no cálculo de custo de todos os produtos.</div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "4px 20px" }}>
          <Field label="Custo da hora de mão de obra (R$)"><input type="number" style={inputStyle(theme)} value={form.labor_cost_per_hour} onChange={(e) => set("labor_cost_per_hour", parseFloat(e.target.value) || 0)} /></Field>
          <Field label="Manutenção de equipamento (%)" hint="% sobre material + mão de obra"><input type="number" style={inputStyle(theme)} value={form.maintenance_percent} onChange={(e) => set("maintenance_percent", parseFloat(e.target.value) || 0)} /></Field>
          <Field label="Despesas fixas mensais (R$)" hint="Luz, água, internet, aluguel…"><input type="number" style={inputStyle(theme)} value={form.monthly_fixed_expenses} onChange={(e) => set("monthly_fixed_expenses", parseFloat(e.target.value) || 0)} /></Field>
          <Field label="Produção mensal estimada (un.)"><input type="number" style={inputStyle(theme)} value={form.monthly_capacity_units} onChange={(e) => set("monthly_capacity_units", parseFloat(e.target.value) || 1)} /></Field>
          <Field label="Margem de lucro padrão (%)"><input type="number" style={inputStyle(theme)} value={form.default_margin_percent} onChange={(e) => set("default_margin_percent", parseFloat(e.target.value) || 0)} /></Field>
          <Field label="Taxa de cartão/marketplace (%)"><input type="number" style={inputStyle(theme)} value={form.card_fee_percent} onChange={(e) => set("card_fee_percent", parseFloat(e.target.value) || 0)} /></Field>
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, margin: "10px 0 4px", cursor: "pointer" }}>
          <input type="checkbox" checked={form.round_to_90} onChange={(e) => set("round_to_90", e.target.checked)} />
          Arredondar preço final para terminar em ",90"
        </label>
      </Card>

      <Card theme={theme} style={{ padding: 24, marginTop: 20 }}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Investimento inicial</div>
        <div style={{ fontSize: 12.5, color: theme.textMuted, marginBottom: 16 }}>
          Quanto você já gastou pra estruturar o negócio — equipamentos, licenças de software, estoque de partida etc. Usado em Relatórios pra acompanhar quanto disso já voltou em forma de lucro das vendas.
        </div>
        <div style={{ maxWidth: 260 }}>
          <Field label="Valor investido (R$)">
            <input type="number" style={inputStyle(theme)} value={form.initial_investment} onChange={(e) => set("initial_investment", parseFloat(e.target.value) || 0)} />
          </Field>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
          <Button theme={theme} onClick={handleSave} style={{ opacity: dirty ? 1 : 0.5 }}><Save size={14} /> Salvar configurações</Button>
        </div>
      </Card>

      <CatalogCard theme={theme} form={form} set={set} dirty={dirty} onSave={handleSave} storeName={storeName} showToast={showToast} />

      <QuoteTextsCard theme={theme} form={form} set={set} dirty={dirty} onSave={handleSave} />

      <div style={{ marginTop: 20 }}>
        <CategoriesCard
          theme={theme}
          showToast={showToast}
          title="Categorias de produtos"
          description="Separam os produtos na lista e no catálogo online (ex: Bolsas, Carteiras, Acessórios)."
          placeholder="Ex: Bolsas, Carteiras, Acessórios…"
          usedBy="Produtos"
          load={fetchProductCategories}
          save={(c) => saveProductCategory(ownerId, c)}
          remove={deleteProductCategory}
        />
      </div>

      <div style={{ marginTop: 20 }}>
        <CategoriesCard
          theme={theme}
          showToast={showToast}
          title="Categorias de materiais"
          description="Aparecem como opções ao cadastrar um material. Compartilhadas entre todos os negócios do mesmo nicho."
          placeholder="Ex: Tecido, Aviamento, Embalagem…"
          usedBy="Materiais"
          load={fetchCategories}
          save={(c) => saveCategory(nicheId, c)}
          remove={deleteCategory}
        />
      </div>

      <PhotosCard theme={theme} ownerId={ownerId} showToast={showToast} onLogoChange={onLogoChange} />
    </div>
  );
}

const formatMB = (bytes) => (bytes / (1024 * 1024)).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " MB";

function PhotosCard({ theme, ownerId, showToast, onLogoChange }) {
  const [progress, setProgress] = useState(null); // { done, total } enquanto otimiza
  const [stopping, setStopping] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [orphans, setOrphans] = useState(null); // null = ainda não procurou
  const stopRef = useRef(false);
  const mountedRef = useRef(true);

  // Saiu da página no meio: para depois da foto atual (o que já foi trocado fica consistente).
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; stopRef.current = true; };
  }, []);

  const busy = !!progress || scanning || deleting;

  const runOptimize = async () => {
    stopRef.current = false;
    setStopping(false);
    setOrphans(null);
    setProgress({ done: 0, total: 0 });
    try {
      const res = await optimizePhotos({
        ownerId,
        onProgress: (done, total) => { if (mountedRef.current) setProgress({ done, total }); },
        shouldStop: () => stopRef.current,
      });
      if (res.logoUrl) onLogoChange(res.logoUrl);
      if (!mountedRef.current) return;
      const parts = [];
      if (res.converted === 0 && res.failed === 0 && !res.stopped) parts.push("Todas as fotos já estão otimizadas.");
      else {
        parts.push(`${res.converted} ${res.converted === 1 ? "foto otimizada" : "fotos otimizadas"}`);
        if (res.converted > 0) parts[0] += ` (${formatMB(res.bytesBefore)} → ${formatMB(res.bytesAfter)})`;
        if (res.failed > 0) parts.push(`${res.failed} não ${res.failed === 1 ? "pôde ser otimizada" : "puderam ser otimizadas"} (a original foi mantida)`);
        if (res.stopped) parts.push("parado — rode de novo pra continuar");
      }
      showToast(parts.join("; ") + (parts[0].endsWith(".") ? "" : "."), res.failed > 0 ? "err" : undefined);
    } catch {
      if (mountedRef.current) showToast("Erro ao otimizar as fotos. Nada foi apagado; tente de novo.", "err");
    } finally {
      if (mountedRef.current) { setProgress(null); setStopping(false); }
    }
  };

  const stop = () => { stopRef.current = true; setStopping(true); };

  const scan = async () => {
    setScanning(true);
    try {
      const list = await listOrphans(ownerId);
      if (mountedRef.current) setOrphans(list);
    } catch {
      if (mountedRef.current) showToast("Erro ao procurar arquivos sem uso.", "err");
    } finally {
      if (mountedRef.current) setScanning(false);
    }
  };

  const orphanBytes = (orphans || []).reduce((s, f) => s + f.size, 0);

  const removeOrphans = async () => {
    if (!orphans?.length) return;
    const n = orphans.length;
    if (!window.confirm(`Apagar ${n} ${n === 1 ? "arquivo sem uso" : "arquivos sem uso"} (${formatMB(orphanBytes)})? Essa ação não pode ser desfeita.`)) return;
    setDeleting(true);
    let error;
    try {
      ({ error } = await deleteFiles(orphans.map((f) => f.path)));
    } catch (e) {
      error = e || new Error("Falha ao apagar");
    }
    if (!mountedRef.current) return;
    setDeleting(false);
    setOrphans(null);
    if (error) { showToast("Erro ao apagar alguns arquivos. Procure de novo pra ver o que sobrou.", "err"); return; }
    showToast(`${n} ${n === 1 ? "arquivo apagado" : "arquivos apagados"}.`);
  };

  return (
    <Card theme={theme} style={{ padding: 24, marginTop: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <Images size={16} color={theme.primary} />
        <div style={{ fontSize: 16, fontWeight: 800 }}>Fotos</div>
      </div>
      <div style={{ fontSize: 12.5, color: theme.textMuted, marginBottom: 6, lineHeight: 1.5 }}>
        Fotos novas já são reduzidas automaticamente. Aqui dá pra reduzir as fotos enviadas antes
        (deixando o app e o catálogo mais leves) e apagar arquivos que nenhum cadastro usa mais.
      </div>
      <div style={{ fontSize: 12.5, color: theme.textMuted, marginBottom: 16, lineHeight: 1.5 }}>
        Evite editar produtos e materiais em outro aparelho enquanto otimiza.
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {progress ? (
          <>
            <Spinner theme={theme} />
            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
              {progress.total ? `Otimizando ${progress.done} de ${progress.total}…` : "Preparando…"}
            </span>
            <Button theme={theme} variant="ghost" onClick={stop} disabled={stopping}>
              <Square size={14} /> {stopping ? "Parando…" : "Parar"}
            </Button>
          </>
        ) : (
          <Button theme={theme} onClick={runOptimize} disabled={busy}><Images size={14} /> Otimizar fotos</Button>
        )}
        <Button theme={theme} variant="ghost" onClick={scan} disabled={busy}>
          {scanning ? <Spinner theme={theme} /> : <Search size={14} />} Procurar arquivos sem uso
        </Button>
      </div>

      {orphans && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 14, fontSize: 13.5 }}>
          {orphans.length === 0 ? (
            <span style={{ color: theme.textMuted }}>Nenhum arquivo sem uso.</span>
          ) : (
            <>
              <span>{orphans.length} {orphans.length === 1 ? "arquivo sem uso" : "arquivos sem uso"} ({formatMB(orphanBytes)})</span>
              <Button theme={theme} variant="danger" onClick={removeOrphans} disabled={busy}>
                {deleting ? <Spinner theme={theme} /> : <Trash2 size={14} />} Apagar
              </Button>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function CategoriesCard({ theme, showToast, title, description, placeholder, usedBy, load, save, remove }) {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const loadedOnce = useRef(false);
  const [modal, setModal] = useState(null); // null | {} | category
  const [deleteTarget, setDeleteTarget] = useState(null);

  const reload = useCallback(async () => {
    if (loadedOnce.current) setRefreshing(true);
    const cats = await load();
    setCategories(cats);
    loadedOnce.current = true;
    setLoading(false);
    setRefreshing(false);
  }, [load]);
  useEffect(() => { reload(); }, [reload]);

  const handleSave = async (c) => {
    const { error } = await save(c);
    if (error) {
      showToast(error.code === "23505" ? "Já existe uma categoria com esse nome." : "Erro ao salvar categoria.", "err");
      return;
    }
    showToast("Categoria salva.");
    setModal(null);
    reload();
  };

  const handleDelete = async (id) => {
    const { error } = await remove(id);
    setDeleteTarget(null);
    if (error) { showToast("Erro ao excluir categoria.", "err"); return; }
    showToast("Categoria removida.");
    reload();
  };

  return (
    <Card theme={theme} style={{ overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: `1px solid ${theme.border}` }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{title}</div>
          <div style={{ fontSize: 12.5, color: theme.textMuted, marginTop: 2 }}>{description}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {refreshing && <Spinner theme={theme} />}
          <Button theme={theme} variant="soft" style={{ padding: "7px 12px", fontSize: 12.5 }} onClick={() => setModal({})}>
            <Plus size={13} /> Nova categoria
          </Button>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 20, fontSize: 13, color: theme.textMuted }}>Carregando categorias…</div>
      ) : categories.length === 0 ? (
        <div style={{ padding: 24, textAlign: "center", color: theme.textMuted, fontSize: 13 }}>Nenhuma categoria cadastrada ainda.</div>
      ) : (
        categories.map((c) => (
          <div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 20px", fontSize: 13.5, borderTop: `1px solid ${theme.border}` }}>
            <span style={{ display: "flex", alignItems: "center", gap: 9, fontWeight: 600 }}>
              <Tag size={14} color={theme.textMuted} /> {c.name}
            </span>
            <div className="desktop-only-actions" style={{ display: "flex", gap: 6 }}>
              <button onClick={() => setModal(c)} style={iconBtn(theme)}><Pencil size={14} /></button>
              <button onClick={() => setDeleteTarget(c)} style={iconBtn(theme)}><Trash2 size={14} /></button>
            </div>
            <div className="mobile-only-actions">
              <ActionsMenu
                theme={theme}
                actions={[
                  { label: "Editar", icon: Pencil, onClick: () => setModal(c) },
                  { label: "Excluir", icon: Trash2, danger: true, onClick: () => setDeleteTarget(c) },
                ]}
              />
            </div>
          </div>
        ))
      )}

      {modal && <CategoryModal theme={theme} category={modal} placeholder={placeholder} onClose={() => setModal(null)} onSave={handleSave} />}
      {deleteTarget && (
        <ConfirmModal
          theme={theme}
          message={`Tem certeza que quer excluir a categoria "${deleteTarget.name}"? ${usedBy} que usam essa categoria ficam sem categoria.`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => handleDelete(deleteTarget.id)}
        />
      )}
    </Card>
  );
}

function CategoryModal({ theme, category, placeholder, onClose, onSave }) {
  const [name, setName] = useState(category.name || "");
  return (
    <Modal theme={theme} title={category.id ? "Editar categoria" : "Nova categoria"} onClose={onClose} width={360}>
      <Field label="Nome da categoria">
        <input style={inputStyle(theme)} value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} autoFocus />
      </Field>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
        <Button theme={theme} variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button theme={theme} onClick={() => name.trim() && onSave({ id: category.id, name: name.trim() })}>Salvar</Button>
      </div>
    </Modal>
  );
}

function CatalogCard({ theme, form, set, dirty, onSave, storeName, showToast }) {
  const savedSlug = form.catalog_slug;
  const url = savedSlug ? catalogUrl(savedSlug) : "";
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); showToast("Link copiado."); }
    catch { showToast("Não deu pra copiar — selecione o link e copie.", "err"); }
  };
  const label = { display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, cursor: "pointer" };

  return (
    <Card theme={theme} style={{ padding: 24, marginTop: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <Store size={16} color={theme.primary} />
        <div style={{ fontSize: 16, fontWeight: 800 }}>Catálogo online</div>
      </div>
      <div style={{ fontSize: 12.5, color: theme.textMuted, marginBottom: 16, lineHeight: 1.5 }}>
        Um link pra mandar pros clientes com os produtos que você escolher (em cada produto: "Mostrar no catálogo online").
        O cliente monta a lista e pede orçamento direto no seu WhatsApp. Custos e margens nunca aparecem.
      </div>

      <label style={{ ...label, marginBottom: 14, fontWeight: 600 }}>
        <input type="checkbox" checked={!!form.catalog_enabled} onChange={(e) => {
          set("catalog_enabled", e.target.checked);
          if (e.target.checked && !form.catalog_slug) set("catalog_slug", slugify(storeName));
        }} />
        Catálogo ligado
      </label>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "4px 20px" }}>
        <Field label="Endereço do catálogo" hint="Só letras, números e hífen. Ex: atelie-maria">
          <input style={inputStyle(theme)} value={form.catalog_slug || ""} onChange={(e) => set("catalog_slug", slugify(e.target.value) || null)} placeholder="atelie-maria" />
        </Field>
        <Field label="WhatsApp que recebe os pedidos" hint="Com DDD. Ex: (11) 98765-4321">
          <input style={inputStyle(theme)} inputMode="tel" value={form.catalog_whatsapp || ""} onChange={(e) => set("catalog_whatsapp", normalizeWhatsapp(e.target.value) || null)} placeholder="11987654321" />
        </Field>
      </div>

      {form.catalog_enabled && url && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 12px", borderRadius: 10, background: theme.surfaceAlt, margin: "6px 0 4px" }}>
          <span style={{ fontSize: 13, fontWeight: 600, flex: "1 1 220px", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{url}</span>
          {dirty ? (
            <span style={{ fontSize: 12, color: theme.textMuted }}>Salve pra o link funcionar.</span>
          ) : (
            <>
              <Button theme={theme} variant="ghost" onClick={copy}><Copy size={14} /> Copiar</Button>
              <a href={url} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                <Button theme={theme} variant="soft"><ExternalLink size={14} /> Abrir</Button>
              </a>
            </>
          )}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
        <Button theme={theme} onClick={onSave} style={{ opacity: dirty ? 1 : 0.5 }}><Save size={14} /> Salvar configurações</Button>
      </div>
    </Card>
  );
}

function QuoteTextsCard({ theme, form, set, dirty, onSave }) {
  const area = { ...inputStyle(theme), resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 };
  // campo vazio: oferece um texto pronto (genérico) pra começar
  const suggest = (key) => !form[key]?.trim() && (
    <button type="button" onClick={() => set(key, QUOTE_TEXT_SUGGESTIONS[key])}
      style={{ border: "none", background: "transparent", color: theme.primary, fontSize: 12, fontWeight: 700, cursor: "pointer", padding: "0 0 6px", fontFamily: "inherit" }}>
      + Usar texto sugerido
    </button>
  );
  return (
    <Card theme={theme} style={{ padding: 24, marginTop: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <FileText size={16} color={theme.primary} />
        <div style={{ fontSize: 16, fontWeight: 800 }}>Textos do orçamento</div>
      </div>
      <div style={{ fontSize: 12.5, color: theme.textMuted, marginBottom: 16, lineHeight: 1.5 }}>
        Linhas começando com "•" viram lista no PDF, e "Título:" numa linha sozinha vira subtítulo.
        Nos modelos, [Total], [Metade] e [Nome do Cliente] são trocados pelos valores de cada orçamento.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "4px 20px" }}>
        <Field label="Frase abaixo do título (opcional)" hint='Ex: "Peças feitas à mão, com carinho". Vazio = sem frase.'>
          <input style={inputStyle(theme)} value={form.quote_subtitle || ""} onChange={(e) => set("quote_subtitle", e.target.value)} />
        </Field>
        <Field label="Agradecimento no final" hint="Vazio = sem agradecimento.">
          <input style={inputStyle(theme)} value={form.quote_thanks ?? DEFAULT_THANKS} onChange={(e) => set("quote_thanks", e.target.value)} />
        </Field>
      </div>
      {suggest("quote_general_conditions")}
      <Field label="Condições gerais" hint="Aparecem em todo orçamento em PDF, num quadro no final.">
        <textarea rows={6} style={area} value={form.quote_general_conditions || ""} onChange={(e) => set("quote_general_conditions", e.target.value)} />
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "4px 20px" }}>
        <div>
        {suggest("quote_template_custom")}
        <Field label="Modelo de pagamento: Sob encomenda" hint='Botão "Modelo: Sob encomenda" no orçamento.'>
          <textarea rows={9} style={area} value={form.quote_template_custom || ""} onChange={(e) => set("quote_template_custom", e.target.value)} />
        </Field>
        </div>
        <div>
        {suggest("quote_template_ready")}
        <Field label="Modelo de pagamento: Pronta entrega" hint='Botão "Modelo: Pronta entrega" no orçamento.'>
          <textarea rows={9} style={area} value={form.quote_template_ready || ""} onChange={(e) => set("quote_template_ready", e.target.value)} />
        </Field>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
        <Button theme={theme} onClick={onSave} style={{ opacity: dirty ? 1 : 0.5 }}><Save size={14} /> Salvar configurações</Button>
      </div>
    </Card>
  );
}
