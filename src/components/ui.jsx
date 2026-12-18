import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, ImageOff, MoreVertical, LayoutGrid, List, Eye, Pencil, Copy, Trash2 } from "lucide-react";
import { brl } from "../pricing.js";
import { thumbUrl } from "../images.js";

export function Spinner({ theme, size = 15, style }) {
  return (
    <span
      className="app-spinner"
      style={{ width: size, height: size, color: theme?.textMuted || "#999", ...style }}
    />
  );
}

export function Card({ theme, children, style, ...rest }) {
  return (
    <div style={{ background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 8, boxShadow: "0 1px 2px rgba(16,24,40,0.04)", ...style }} {...rest}>
      {children}
    </div>
  );
}

export function Button({ theme, variant = "primary", children, style, ...rest }) {
  const base = {
    display: "inline-flex", alignItems: "center", gap: 6,
    padding: "9px 14px", borderRadius: 8, fontSize: 13.5, fontWeight: 700,
    cursor: "pointer", border: "1px solid transparent", transition: "opacity .15s",
  };
  const variants = {
    primary: { background: theme.primary, color: "#fff" },
    ghost: { background: "transparent", color: theme.text, border: `1px solid ${theme.border}` },
    danger: { background: "transparent", color: theme.danger, border: `1px solid ${theme.border}` },
    soft: { background: theme.primarySoft, color: theme.primary },
  };
  return (
    <button
      style={{ ...base, ...variants[variant], ...style }}
      onMouseEnter={(e) => (e.currentTarget.style.opacity = 0.8)}
      onMouseLeave={(e) => (e.currentTarget.style.opacity = 1)}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Field({ label, children, hint }) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 5, opacity: 0.75 }}>{label}</div>
      {children}
      {hint && <div style={{ fontSize: 11, opacity: 0.55, marginTop: 3 }}>{hint}</div>}
    </label>
  );
}

export function inputStyle(theme) {
  return {
    width: "100%", padding: "9px 11px", borderRadius: 8,
    border: `1px solid ${theme.border}`, fontSize: 13.5,
    background: theme.bg, color: theme.text, outline: "none", boxSizing: "border-box",
  };
}

export function iconBtn(theme) {
  return {
    background: theme.surfaceAlt, border: "none", borderRadius: 8, width: 34, height: 34,
    display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: theme.text,
    flexShrink: 0,
  };
}

export function Modal({ theme, title, onClose, children, width = 480 }) {
  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(20,18,15,0.45)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "5vh 16px", zIndex: 50, overflowY: "auto" }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: theme.surface, borderRadius: 12, width: "100%", maxWidth: width, padding: 22, color: theme.text, boxShadow: "0 20px 60px rgba(0,0,0,0.25)" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 17, fontWeight: 800 }}>{title}</div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", opacity: 0.5 }}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function StatCard({ theme, icon: Icon, label, value, sub, tone }) {
  return (
    <Card theme={theme} style={{ padding: "22px 20px", flex: "1 1 200px", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, color: theme.textMuted }}>
        <Icon size={15} />
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</span>
      </div>
      <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 30, fontWeight: 800, letterSpacing: "-0.5px", color: tone || theme.text }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, color: theme.textMuted, marginTop: 5 }}>{sub}</div>}
    </Card>
  );
}

export function Row({ theme, label, value, bold, tone, hint }) {
  return (
    <div style={{ padding: "3px 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
        <span style={{ color: theme.textMuted }}>{label}</span>
        <span style={{ fontWeight: bold ? 700 : 600, color: tone || theme.text }}>{value}</span>
      </div>
      {hint && <div style={{ fontSize: 10.5, color: theme.textMuted, opacity: 0.75, marginTop: 1, lineHeight: 1.3 }}>{hint}</div>}
    </div>
  );
}

// Resumo de custos do cadastro: grade de 3 colunas (descrição | campo | valor),
// todas as linhas com a mesma altura e separadas por uma linha fina.
const COST_GRID = { display: "grid", gridTemplateColumns: "minmax(0,1fr) 104px 124px", alignItems: "center", columnGap: 14 };

/** Campo numérico com a unidade dentro da caixa. Vazio = null (usa o padrão). */
function InlineNumber({ theme, value, onChange, placeholder, prefix, suffix, step = "0.01" }) {
  const custom = value != null;
  return (
    <div style={{
      display: "flex", alignItems: "center", height: 32, padding: "0 9px", borderRadius: 8, gap: 4,
      border: `1px solid ${custom ? theme.primary : theme.border}`, background: theme.surface,
    }}>
      {prefix && <span style={{ fontSize: 12, color: theme.textMuted }}>{prefix}</span>}
      <input
        type="number" step={step} min={0} placeholder={placeholder}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : parseFloat(e.target.value))}
        style={{ flex: 1, minWidth: 0, width: "100%", border: "none", outline: "none", background: "transparent", fontSize: 13.5, fontWeight: 600, textAlign: "right", color: theme.text, padding: 0 }}
      />
      {suffix && <span style={{ fontSize: 12, color: theme.textMuted }}>{suffix}</span>}
    </div>
  );
}

function CostLine({ theme, label, hint, input, value, strong, tone, last }) {
  return (
    <div className="cost-line" style={{ ...COST_GRID, minHeight: 50, padding: "8px 0", borderBottom: last ? "none" : `1px solid ${theme.border}` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: strong ? 700 : 500, color: theme.text }}>{label}</div>
        {hint && <div className="cost-hint" style={{ fontSize: 11, color: theme.textMuted, marginTop: 2, lineHeight: 1.35 }}>{hint}</div>}
      </div>
      <div>{input}</div>
      <div style={{ fontSize: 13.5, fontWeight: strong ? 800 : 600, textAlign: "right", color: tone || theme.text, whiteSpace: "nowrap" }}>{value}</div>
    </div>
  );
}

/**
 * Resumo de custos/preço do cadastro de produto ou kit. Margem, manutenção e
 * rateio são editáveis direto aqui (vazio = padrão das Configurações); o
 * preço sugerido e o preço manual ficam destacados no fim.
 */
export function CostSummaryCard({ theme, calc, form, set, settings, isKit }) {
  const who = isKit ? "neste kit" : "neste produto";
  const marginAmount = calc.subtotal * (calc.margin / 100);
  const hasManual = calc.hasOverride;

  const priceLine = (label, hint, value, active, last) => (
    <div className="cost-price-line" style={{ ...COST_GRID, gridTemplateColumns: "minmax(0,1fr) auto", minHeight: 54, padding: "8px 0", borderBottom: last ? "none" : `1px dashed ${theme.primary}55` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 700, color: active ? theme.text : theme.textMuted }}>
          {label}
          {active && (
            <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: 0.4, whiteSpace: "nowrap", padding: "2px 6px", borderRadius: 5, background: theme.primary, color: theme.surface }}>EM USO</span>
          )}
        </div>
        <div className="cost-hint" style={{ fontSize: 11, color: theme.textMuted, marginTop: 2, lineHeight: 1.35 }}>{hint}</div>
      </div>
      <div style={{ fontSize: 18, fontWeight: 800, textAlign: "right", whiteSpace: "nowrap", color: active ? theme.primary : theme.textMuted }}>{value}</div>
    </div>
  );

  return (
    <div style={{ background: theme.surfaceAlt, borderRadius: 12, padding: "6px 18px 16px", marginTop: 4 }}>
      {isKit ? (
        <CostLine theme={theme} label="Custo dos produtos + materiais extras" value={brl(calc.materialsCost)}
          hint="Custo (não o preço) de cada produto do kit + materiais extras." />
      ) : (
        <>
          <CostLine theme={theme} label="Materiais / componentes" value={brl(calc.materialsCost)}
            hint="Ficha técnica: preço × quantidade, com a % de perda." />
          <CostLine theme={theme} label="Mão de obra" value={brl(calc.laborCost)}
            hint="Tempo de produção × custo da hora (Configurações)." />
        </>
      )}
      <CostLine theme={theme} label="Manutenção de equipamento" value={brl(calc.maintenanceCost)}
        input={<InlineNumber theme={theme} step="0.1" suffix="%" placeholder={String(settings.maintenance_percent)}
          value={form.maintenance_percent_override} onChange={(v) => set("maintenance_percent_override", v)} />}
        hint={calc.customMaintenance ? `Personalizado ${who} · padrão ${settings.maintenance_percent}%` : "Vazio = padrão das Configurações."} />
      <CostLine theme={theme} label="Rateio de despesas fixas" value={brl(calc.fixedExpenseShare)}
        input={<InlineNumber theme={theme} prefix="R$" placeholder={calc.defaultFixedExpenseShare.toFixed(2)}
          value={form.fixed_expense_share_override} onChange={(v) => set("fixed_expense_share_override", v)} />}
        hint={calc.customFixedExpense ? `Personalizado ${who} · padrão ${brl(calc.defaultFixedExpenseShare)}` : "Vazio = padrão das Configurações."} />
      <CostLine theme={theme} label="Custo total" value={brl(calc.subtotal)} strong
        hint={isKit ? "Produtos/materiais + manutenção + rateio." : "Materiais + mão de obra + manutenção + rateio."} />
      <CostLine theme={theme} label="Margem" value={`+ ${brl(marginAmount)}`}
        input={<InlineNumber theme={theme} step="1" suffix="%" placeholder={String(settings.default_margin_percent)}
          value={form.margin_percent} onChange={(v) => set("margin_percent", v)} />}
        hint={`Sobre o custo total · padrão ${settings.default_margin_percent}%`} />
      <CostLine theme={theme} label="Lucro líquido estimado" value={`${brl(calc.profit)} (${calc.realMarginPercent.toFixed(0)}%)`} last
        tone={calc.belowCost ? theme.danger : theme.good} hint="Preço de venda − custo total." />

      <div style={{ marginTop: 10, padding: "4px 16px", borderRadius: 10, background: theme.primarySoft, border: `1.5px solid ${theme.primary}` }}>
        {priceLine("Preço sugerido", "Custo + margem + taxa de cartão, arredondado (,90).", brl(calc.roundedPrice), !hasManual)}
        {priceLine("Preço de venda (manual)",
          !hasManual ? "Não definido — vale o preço sugerido."
            : calc.belowCost ? "Atenção: abaixo do custo — cada venda dá prejuízo."
              : "Usado no lucro, no estoque e nas vendas.",
          hasManual ? brl(calc.finalPrice) : "—", hasManual, true)}
      </div>
    </div>
  );
}

function fmtQty(n) {
  return Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

/** Lista "material — quanto sai · quanto fica" do desconto de materiais. */
export function MaterialUsageList({ theme, usage }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {usage.map(({ material, qty }) => {
        const after = Number(material.stock) - qty;
        return (
          <div key={material.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5 }}>
            <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{material.name}</span>
            <span style={{ whiteSpace: "nowrap", color: after < 0 ? theme.danger : theme.textMuted }}>
              {qty < 0 ? "+" : "−"} {fmtQty(Math.abs(qty))} {material.unit} · fica {fmtQty(after)} {material.unit}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Caixa do cadastro de produto/kit que mostra quanto de cada material vai
 * sair do estoque ao salvar, com a opção de não descontar.
 */
export function MaterialDeductionBox({ theme, usage, units, checked, onChange, hasMaterials, stock }) {
  if (!usage.length) {
    if (!hasMaterials) return null;
    const msg = units > 0
      ? "Os materiais dessa ficha são antigos (sem estoque controlado), então não há o que descontar."
      : Number(stock) > 0
        ? "Os materiais das peças em estoque já foram descontados. Se aumentar a quantidade em estoque ou mudar os materiais da ficha, a diferença é descontada."
        : "Preencha a \"Quantidade em estoque\" (peças prontas) pra descontar os materiais delas do estoque.";
    return (
      <div style={{ border: `1px dashed ${theme.border}`, borderRadius: 10, padding: "10px 12px", margin: "0 0 14px", background: theme.surface }}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Descontar materiais do estoque</div>
        <div style={{ fontSize: 12, color: theme.textMuted, lineHeight: 1.45 }}>{msg}</div>
      </div>
    );
  }
  return (
    <div style={{ border: `1px solid ${checked ? theme.primary : theme.border}`, borderRadius: 10, padding: "10px 12px", margin: "0 0 14px", background: theme.surface }}>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, cursor: "pointer", marginBottom: checked ? 8 : 0 }}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {units > 0 ? `Descontar materiais do estoque (${fmtQty(units)} un.)` : "Ajustar estoque de materiais (a ficha mudou)"}
      </label>
      {checked
        ? <MaterialUsageList theme={theme} usage={usage} />
        : <div style={{ fontSize: 12, color: theme.textMuted, marginTop: 4 }}>O estoque de materiais fica como está.</div>}
    </div>
  );
}

/** Escolha da categoria no cadastro de produto/kit. */
export function CategoryField({ theme, categories, value, onChange }) {
  return (
    <Field label="Categoria" hint={categories.length ? undefined : "Crie as categorias em Configurações."}>
      <select style={inputStyle(theme)} value={value || ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Sem categoria</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </Field>
  );
}

/** Opções do catálogo público no cadastro de produto/kit. */
export function CatalogFields({ theme, form, set }) {
  const shown = !!form.show_in_catalog;
  const label = { display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" };
  return (
    <div style={{ border: `1px solid ${shown ? theme.primary : theme.border}`, borderRadius: 10, padding: "10px 12px", margin: "0 0 14px", background: theme.surface }}>
      <label style={{ ...label, fontWeight: 600 }}>
        <input type="checkbox" checked={shown} onChange={(e) => set("show_in_catalog", e.target.checked)} />
        Mostrar no catálogo online
      </label>
      {shown && (
        <label style={{ ...label, marginTop: 8, marginLeft: 24 }}>
          <input type="checkbox" checked={form.catalog_show_price !== false} onChange={(e) => set("catalog_show_price", e.target.checked)} />
          Mostrar o preço
          <span style={{ fontSize: 12, color: theme.textMuted }}>(desmarcado = "preço sob consulta")</span>
        </label>
      )}
    </div>
  );
}

export function Pagination({ theme, page, totalPages, onChange }) {
  if (totalPages <= 1) return null;
  const navBtn = (disabled) => ({
    width: 30, height: 30, borderRadius: 8, border: `1px solid ${theme.border}`,
    background: theme.surface, display: "flex", alignItems: "center", justifyContent: "center",
    cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.4 : 1, color: theme.text,
  });
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: "16px 0 4px" }}>
      <button style={navBtn(page <= 1)} disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={15} /></button>
      <span style={{ fontSize: 12.5, color: theme.textMuted, minWidth: 92, textAlign: "center" }}>Página {page} de {totalPages}</span>
      <button style={navBtn(page >= totalPages)} disabled={page >= totalPages} onClick={() => onChange(page + 1)}><ChevronRight size={15} /></button>
    </div>
  );
}

export function SortHeader({ theme, label, field, sort, onSort, align }) {
  const active = sort.field === field;
  return (
    <button
      onClick={() => onSort(field)}
      style={{
        display: "flex", alignItems: "center", gap: 3, background: "none", border: "none", padding: 0,
        cursor: "pointer", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4,
        color: theme.textMuted, justifyContent: align === "right" ? "flex-end" : "flex-start", width: "100%",
      }}
    >
      {label}
      {active && (sort.dir === "asc" ? <ChevronUp size={12} color={theme.primary} /> : <ChevronDown size={12} color={theme.primary} />)}
    </button>
  );
}

export function ActionsMenu({ theme, actions }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);

  const openMenu = () => {
    const rect = btnRef.current.getBoundingClientRect();
    setPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (menuRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onDismiss = () => setOpen(false);
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("scroll", onDismiss, true);
    window.addEventListener("resize", onDismiss);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("scroll", onDismiss, true);
      window.removeEventListener("resize", onDismiss);
    };
  }, [open]);

  return (
    <>
      <button ref={btnRef} onClick={() => (open ? setOpen(false) : openMenu())} style={iconBtn(theme)}>
        <MoreVertical size={16} />
      </button>
      {open && pos && createPortal(
        <div ref={menuRef} style={{ position: "fixed", top: pos.top, right: pos.right, background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 10, boxShadow: "0 10px 30px rgba(0,0,0,0.18)", minWidth: 170, zIndex: 1000, overflow: "hidden" }}>
          {actions.map((a, i) => {
            const Icon = a.icon;
            return (
              <button
                key={i}
                onClick={() => { setOpen(false); a.onClick(); }}
                style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "11px 14px", background: "none", border: "none", cursor: "pointer", fontSize: 13, fontWeight: 600, color: a.danger ? theme.danger : theme.text, textAlign: "left" }}
              >
                {Icon && <Icon size={14} />}
                {a.label}
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}

export function ConfirmModal({ theme, title = "Confirmar exclusão", message, confirmLabel = "Excluir", onConfirm, onCancel }) {
  return (
    <Modal theme={theme} title={title} onClose={onCancel} width={380}>
      <div style={{ fontSize: 13.5, color: theme.textMuted, marginBottom: 20, lineHeight: 1.5 }}>{message}</div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <Button theme={theme} variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button theme={theme} onClick={onConfirm} style={{ background: theme.danger }}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export function MaterialDetailModal({ theme, material, onClose }) {
  const low = Number(material.stock) <= Number(material.min_stock);
  const [lightbox, setLightbox] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState(0);
  const images = material.image_urls || [];
  return (
    <Modal theme={theme} title={material.name} onClose={onClose} width={420}>
      {images[0] ? (
        <img src={thumbUrl(images[0])} loading="lazy" decoding="async" alt="" onClick={() => setLightbox(true)} style={{ width: "100%", height: 160, objectFit: "cover", borderRadius: 8, marginBottom: 14, cursor: "zoom-in" }} />
      ) : (
        <div style={{ height: 160, borderRadius: 8, background: theme.surfaceAlt, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
          <ImageOff size={26} color={theme.textMuted} />
        </div>
      )}
      <Row theme={theme} label="Categoria" value={material.category || "—"} />
      <Row theme={theme} label="Preço" value={`${brl(material.price)} / ${material.unit}`} />
      <Row theme={theme} label="Estoque" value={`${material.stock} ${material.unit}`} tone={low ? theme.danger : undefined} />
      <Row theme={theme} label="Estoque mínimo" value={`${material.min_stock} ${material.unit}`} />
      <Row theme={theme} label="% de perda" value={`${material.waste_percent || 0}%`} />
      {material.reference_measure && <Row theme={theme} label="Medida de referência" value={material.reference_measure} />}
      {material.supplier && <Row theme={theme} label="Fornecedor" value={material.supplier} />}
      {material.technical_description && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${theme.border}` }}>
          <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, opacity: 0.6, marginBottom: 6 }}>Descrição técnica</div>
          <div style={{ fontSize: 13, color: theme.text, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{material.technical_description}</div>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
        <Button theme={theme} variant="ghost" onClick={onClose}>Fechar</Button>
      </div>
      {lightbox && <Lightbox images={images} index={lightboxIdx} onChangeIndex={setLightboxIdx} onClose={() => setLightbox(false)} />}
    </Modal>
  );
}

export function Lightbox({ images, index = 0, onChangeIndex, onClose }) {
  const list = images && images.length ? images : [];
  const current = Math.min(index, Math.max(list.length - 1, 0));

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (list.length > 1 && e.key === "ArrowLeft") onChangeIndex((current - 1 + list.length) % list.length);
      if (list.length > 1 && e.key === "ArrowRight") onChangeIndex((current + 1) % list.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, list.length, onChangeIndex, onClose]);

  if (list.length === 0) return null;
  const navBtn = { position: "absolute", top: "50%", transform: "translateY(-50%)", width: 44, height: 44, borderRadius: "50%", border: "none", background: "rgba(255,255,255,0.14)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(10,10,10,0.92)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <button onClick={(e) => { e.stopPropagation(); onClose(); }} style={{ position: "absolute", top: 18, right: 18, width: 38, height: 38, borderRadius: "50%", border: "none", background: "rgba(255,255,255,0.14)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
        <X size={18} />
      </button>
      <img src={list[current]} alt="" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "90vw", maxHeight: "88vh", objectFit: "contain", borderRadius: 6 }} />
      {list.length > 1 && (
        <>
          <button onClick={(e) => { e.stopPropagation(); onChangeIndex((current - 1 + list.length) % list.length); }} style={{ ...navBtn, left: 18 }}>
            <ChevronLeft size={22} />
          </button>
          <button onClick={(e) => { e.stopPropagation(); onChangeIndex((current + 1) % list.length); }} style={{ ...navBtn, right: 18 }}>
            <ChevronRight size={22} />
          </button>
          <div style={{ position: "absolute", bottom: 22, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 6 }}>
            {list.map((_, i) => (
              <span
                key={i}
                onClick={(e) => { e.stopPropagation(); onChangeIndex(i); }}
                style={{ width: 7, height: 7, borderRadius: "50%", background: i === current ? "#fff" : "rgba(255,255,255,0.4)", cursor: "pointer" }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function Carousel({ theme, images, height = 200, sizes = "(max-width: 600px) 100vw, 320px" }) {
  const [idx, setIdx] = React.useState(0);
  const [lightbox, setLightbox] = React.useState(false);
  const list = images && images.length ? images : [];
  const current = Math.min(idx, Math.max(list.length - 1, 0));
  const url = list[current];
  const thumb = url ? thumbUrl(url) : url;
  // Foto otimizada: o navegador escolhe a miniatura (480) ou a principal (1600) conforme a tela.
  // Foto antiga (sem variante): só a original, como antes.
  const srcSetProps = thumb !== url ? { srcSet: `${thumb} 480w, ${url} 1600w`, sizes } : {};
  if (list.length === 0) {
    return (
      <div style={{ height, background: theme.surfaceAlt, display: "flex", alignItems: "center", justifyContent: "center", color: theme.textMuted, borderRadius: 8 }}>
        <ImageOff size={26} />
      </div>
    );
  }
  return (
    <div style={{ position: "relative", height, borderRadius: 8, overflow: "hidden", background: theme.surfaceAlt }}>
      <img src={thumb} {...srcSetProps} loading="lazy" decoding="async" alt="" onClick={() => setLightbox(true)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", cursor: "zoom-in" }} />
      {list.length > 1 && (
        <>
          <button onClick={() => setIdx((current - 1 + list.length) % list.length)} style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", width: 28, height: 28, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.45)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <ChevronLeft size={15} />
          </button>
          <button onClick={() => setIdx((current + 1) % list.length)} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", width: 28, height: 28, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.45)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <ChevronRight size={15} />
          </button>
          <div style={{ position: "absolute", bottom: 8, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 5 }}>
            {list.map((_, i) => (
              <span key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: i === current ? "#fff" : "rgba(255,255,255,0.5)" }} />
            ))}
          </div>
        </>
      )}
      {lightbox && <Lightbox images={list} index={current} onChangeIndex={setIdx} onClose={() => setLightbox(false)} />}
    </div>
  );
}

export const UNIT_OPTIONS = [
  { value: "m", label: "metro (m)" },
  { value: "cm", label: "centímetro (cm)" },
  { value: "m2", label: "metro² (m²)" },
  { value: "cm2", label: "centímetro² (cm²)" },
  { value: "kg", label: "quilo (kg)" },
  { value: "g", label: "grama (g)" },
  { value: "l", label: "litro (L)" },
  { value: "ml", label: "mililitro (ml)" },
  { value: "un", label: "unidade" },
];

/** Modo de exibição ("cards" | "table") lembrado por página no navegador. */
export function useViewMode(key, fallback = "cards") {
  const storageKey = `precifica.view.${key}`;
  const [mode, setMode] = useState(() => {
    try { return localStorage.getItem(storageKey) || fallback; } catch { return fallback; }
  });
  const change = (next) => {
    setMode(next);
    try { localStorage.setItem(storageKey, next); } catch { /* sem storage, só não lembra */ }
  };
  return [mode, change];
}

export function ViewToggle({ theme, value, onChange }) {
  const btn = (mode, Icon, title) => (
    <button
      onClick={() => onChange(mode)}
      title={title}
      style={{
        width: 34, height: 34, border: "none", borderRadius: 7, cursor: "pointer",
        display: "flex", alignItems: "center", justifyContent: "center",
        background: value === mode ? theme.surface : "transparent",
        color: value === mode ? theme.text : theme.textMuted,
        boxShadow: value === mode ? "0 1px 2px rgba(16,24,40,0.08)" : "none",
      }}
    >
      <Icon size={15} />
    </button>
  );
  return (
    <div style={{ display: "flex", gap: 2, padding: 2, borderRadius: 9, background: theme.surfaceAlt, flexShrink: 0 }}>
      {btn("cards", LayoutGrid, "Ver em cards (com fotos)")}
      {btn("table", List, "Ver em lista (tabela)")}
    </div>
  );
}

/** Miniatura clicável (abre a foto grande). */
export function Thumb({ theme, images, size = 38 }) {
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const list = images || [];
  return (
    <div style={{ width: size, height: size, borderRadius: 6, overflow: "hidden", background: theme.surfaceAlt, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      {list[0] ? (
        <img src={thumbUrl(list[0])} loading="lazy" decoding="async" alt="" onClick={() => { setIdx(0); setOpen(true); }} style={{ width: "100%", height: "100%", objectFit: "cover", cursor: "zoom-in" }} />
      ) : (
        <ImageOff size={Math.round(size * 0.42)} color={theme.textMuted} />
      )}
      {open && <Lightbox images={list} index={idx} onChangeIndex={setIdx} onClose={() => setOpen(false)} />}
    </div>
  );
}

/**
 * Tabela simples em grid. columns: [{ label, width, align, render(row) }].
 * Rola na horizontal em tela pequena em vez de espremer as colunas.
 */
export function DataTable({ theme, columns, rows, rowKey, minWidth = 760, empty }) {
  const template = columns.map((c) => c.width || "1fr").join(" ");
  const cell = (c) => ({ display: "flex", alignItems: "center", justifyContent: c.align === "right" ? "flex-end" : c.align === "center" ? "center" : "flex-start", minWidth: 0, gap: 6 });
  return (
    <Card theme={theme} style={{ overflow: "hidden" }}>
      <div style={{ overflowX: "auto" }}>
        <div style={{ minWidth }}>
          <div style={{ display: "grid", gridTemplateColumns: template, gap: 12, padding: "10px 16px", background: theme.surfaceAlt, borderBottom: `1px solid ${theme.border}`, fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, color: theme.textMuted }}>
            {columns.map((c, i) => <div key={i} style={cell(c)}>{c.label}</div>)}
          </div>
          {rows.length === 0 && empty && <div style={{ padding: 24, textAlign: "center", color: theme.textMuted, fontSize: 13 }}>{empty}</div>}
          {rows.map((row, ri) => (
            <div key={rowKey(row)} style={{ display: "grid", gridTemplateColumns: template, gap: 12, padding: "9px 16px", alignItems: "center", fontSize: 13.5, borderBottom: ri < rows.length - 1 ? `1px solid ${theme.border}` : "none" }}>
              {columns.map((c, i) => <div key={i} style={cell(c)}>{c.render(row)}</div>)}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

/** Ações de linha das tabelas de produtos/kits. Só mostra o que for passado. */
export function RowActions({ theme, onView, onEdit, onDuplicate, onDelete }) {
  const btn = { ...iconBtn(theme), width: 30, height: 30, borderRadius: 7 };
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {onView && <button onClick={onView} style={btn} title="Ver produto"><Eye size={13} /></button>}
      {onEdit && <button onClick={onEdit} style={btn} title="Editar"><Pencil size={13} /></button>}
      {onDuplicate && <button onClick={onDuplicate} style={btn} title="Duplicar"><Copy size={13} /></button>}
      {onDelete && <button onClick={onDelete} style={btn} title="Apagar"><Trash2 size={13} /></button>}
    </div>
  );
}
