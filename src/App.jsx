import React, { useEffect, useState, useCallback, useRef, Suspense } from "react";
import {
  LayoutDashboard, Boxes, ShoppingBag, Settings2, Tag,
  ShieldCheck, FileText, LogOut, CheckCircle2, AlertTriangle, Menu, TrendingUp, Layers, ShoppingCart, Bell, UserCircle, History,
} from "lucide-react";
import { supabase } from "./supabaseClient";
import { FALLBACK_THEME, SERIF } from "./theme";
import Login from "./pages/Login.jsx";
import { Spinner } from "./components/ui.jsx";
import { lazyWithReload } from "./lazyWithReload.js";
// Telas carregadas sob demanda (Login fica no pacote inicial)
const Dashboard = lazyWithReload(() => import("./pages/Dashboard.jsx"), "Dashboard");
const Materials = lazyWithReload(() => import("./pages/Materials.jsx"), "Materials");
const Products = lazyWithReload(() => import("./pages/Products.jsx"), "Products");
const Kits = lazyWithReload(() => import("./pages/Kits.jsx"), "Kits");
const Sales = lazyWithReload(() => import("./pages/Sales.jsx"), "Sales");
const SalesHistory = lazyWithReload(() => import("./pages/SalesHistory.jsx"), "SalesHistory");
const SettingsPage = lazyWithReload(() => import("./pages/SettingsPage.jsx"), "SettingsPage");
const Admin = lazyWithReload(() => import("./pages/Admin.jsx"), "Admin");
const Quotes = lazyWithReload(() => import("./pages/Quotes.jsx"), "Quotes");
const Reports = lazyWithReload(() => import("./pages/Reports.jsx"), "Reports");

function initials(name) {
  return (name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "?";
}

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = carregando
  const [profile, setProfile] = useState(null);
  const [niche, setNiche] = useState(null);
  const [tab, setTab] = useState("dashboard");
  const [toast, setToast] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [autoOpenTab, setAutoOpenTab] = useState(null);
  const loadedForUserId = useRef(null);

  const navigateTo = (tabId, openNew) => {
    setTab(tabId);
    if (openNew) setAutoOpenTab(tabId);
  };

  const showToast = (msg, kind = "ok") => { setToast({ msg, kind }); setTimeout(() => setToast(null), 2600); };

  // ---- sessão ----
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // ---- carregar só o perfil (dados de cada página são buscados por ela mesma) ----
  // O cliente do Supabase revalida a sessão (e re-emite onAuthStateChange) toda
  // vez que a aba volta a ficar em foco — isso NÃO deve recarregar o perfil nem
  // resetar a tela; só quando o usuário logado realmente muda (login/logout).
  const loadProfile = useCallback(async (userId) => {
    setLoadingProfile(true);
    const { data: prof } = await supabase
      .from("profiles").select("*, niches(*), subscription_plans(*)").eq("id", userId).single();
    setProfile(prof);
    setNiche(prof?.niches || null);
    setLoadingProfile(false);
  }, []);

  useEffect(() => {
    if (!session) {
      loadedForUserId.current = null;
      setProfile(null);
      return;
    }
    if (loadedForUserId.current === session.user.id) return;
    loadedForUserId.current = session.user.id;
    loadProfile(session.user.id);
  }, [session, loadProfile]);

  // ---- favicon do navegador: usa a logo do usuário logado, quando existir ----
  useEffect(() => {
    if (!profile?.logo_url) return;
    let link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = profile.logo_url;
  }, [profile?.logo_url]);

  if (session === undefined) return <FullscreenMsg text="Carregando…" />;
  if (!session) return <Login />;
  if (loadingProfile || !profile) return <FullscreenMsg text="Carregando seus dados…" />;

  const theme = niche?.theme || FALLBACK_THEME;
  const isAdmin = profile.role === "admin";
  const plan = profile.subscription_plans || null;
  const ownerId = session.user.id;
  const nicheId = profile.niche_id;

  const logout = async () => { await supabase.auth.signOut(); };

  // `group` = título da seção no menu lateral (aparece quando muda de um item pro outro)
  const TABS = [
    { id: "dashboard", label: "Visão geral", icon: LayoutDashboard },
    { id: "materiais", label: "Materiais", icon: Boxes, group: "Catálogo" },
    { id: "produtos", label: "Produtos", icon: ShoppingBag, group: "Catálogo" },
    { id: "kits", label: "Kits", icon: Layers, group: "Catálogo" },
    { id: "vendas", label: "Peças prontas", icon: ShoppingCart, group: "Estoque e vendas" },
    { id: "historico_vendas", label: "Saídas", icon: History, group: "Estoque e vendas" },
    { id: "orcamentos", label: "Orçamentos", icon: FileText, group: "Estoque e vendas" },
    { id: "relatorios", label: "Relatórios", icon: TrendingUp, group: "Análise" },
    { id: "config", label: "Configurações", icon: Settings2, group: "" },
    ...(isAdmin ? [{ id: "admin", label: "Admin", icon: ShieldCheck, group: "" }] : []),
  ];
  const activeTab = TABS.find((t) => t.id === tab);

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: theme.bg, fontFamily: "'Manrope', sans-serif", color: theme.text }}>

      {/* sidebar */}
      <div className={`app-sidebar${mobileNavOpen ? " open" : ""}`} style={{ width: 236, flexShrink: 0, background: theme.surface, borderRight: `1px solid ${theme.border}`, display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: "26px 16px 22px", textAlign: "center" }}>
          {profile.logo_url ? (
            <img src={profile.logo_url} alt="" style={{ width: 76, height: 76, borderRadius: "50%", objectFit: "cover", border: `1px solid ${theme.border}` }} />
          ) : (
            <div style={{ width: 76, height: 76, borderRadius: "50%", background: theme.primary, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Tag size={26} color="#fff" />
            </div>
          )}
          <div style={{ fontFamily: SERIF, fontSize: 14, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, lineHeight: 1.4 }}>
            {profile.full_name || "Precifica"}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 12px" }}>
          {TABS.map((t, i) => {
            const Icon = t.icon; const active = tab === t.id;
            const newGroup = i > 0 && t.group !== TABS[i - 1].group;
            return (
              <React.Fragment key={t.id}>
                {newGroup && (t.group ? (
                  <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: 0.6, textTransform: "uppercase", color: theme.textMuted, opacity: 0.7, padding: "14px 12px 4px" }}>{t.group}</div>
                ) : (
                  <div style={{ borderTop: `1px solid ${theme.border}`, margin: "10px 12px 6px" }} />
                ))}
                <button
                  onClick={() => { setTab(t.id); setMobileNavOpen(false); }}
                  style={{
                    display: "flex", alignItems: "center", gap: 11, padding: "10px 12px", borderRadius: 8,
                    fontSize: 13, fontWeight: active ? 700 : 600, border: "none", cursor: "pointer", textAlign: "left",
                    background: active ? theme.primary : "transparent", color: active ? "#fff" : theme.textMuted,
                  }}
                >
                  <Icon size={16} /> {t.label}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <div style={{ flex: 1 }} />

        <div style={{ margin: 12, padding: 12, background: theme.bg, borderRadius: 10, display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 30, height: 30, borderRadius: "50%", background: theme.primarySoft, color: theme.primary, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
            {initials(profile.full_name)}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1.2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{profile.full_name}</div>
            <div style={{ fontSize: 10.5, color: theme.textMuted }}>{isAdmin ? "Admin" : (niche?.name || "Sem nicho")}</div>
          </div>
          <button onClick={logout} style={{ background: "none", border: "none", cursor: "pointer", color: theme.textMuted, display: "flex", padding: 0 }} title="Sair">
            <LogOut size={15} />
          </button>
        </div>
      </div>

      <div className={`app-backdrop${mobileNavOpen ? " open" : ""}`} onClick={() => setMobileNavOpen(false)} />

      {/* main */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        <div className="app-topbar" style={{ display: "flex", alignItems: "center", gap: 14, padding: "22px 44px", background: theme.surface, borderBottom: `1px solid ${theme.border}` }}>
          <button className="app-menu-btn" onClick={() => setMobileNavOpen(true)} style={{ background: "none", border: `1px solid ${theme.border}`, borderRadius: 8, width: 36, height: 36, alignItems: "center", justifyContent: "center", cursor: "pointer", color: theme.text, flexShrink: 0 }}>
            <Menu size={17} />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: SERIF, fontSize: 12, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: theme.textMuted, marginBottom: 6 }}>
              {niche?.name || "Sem nicho"}
            </div>
            <div style={{ fontFamily: SERIF, fontSize: 28, fontWeight: 700, letterSpacing: "-0.2px" }}>{activeTab?.label}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            <button
              onClick={() => navigateTo("dashboard")}
              title="Notificações"
              style={{ background: "none", border: `1px solid ${theme.border}`, borderRadius: "50%", width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: theme.text }}
            >
              <Bell size={16} />
            </button>
            <button
              onClick={() => navigateTo("config")}
              title="Minha conta"
              style={{ background: "none", border: `1px solid ${theme.border}`, borderRadius: "50%", width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: theme.text }}
            >
              <UserCircle size={18} />
            </button>
          </div>
        </div>

        <div className="app-content" style={{ padding: "32px 44px 60px", display: "flex", flexDirection: "column", gap: 22 }}>
          <Suspense fallback={<div style={{ display: "flex", justifyContent: "center", padding: 40, color: theme.textMuted }}><Spinner theme={theme} size={22} /></div>}>
            {tab === "dashboard" && <Dashboard theme={theme} ownerId={ownerId} ownerName={profile.full_name} logoUrl={profile.logo_url} showToast={showToast} onQuickNavigate={navigateTo} />}
            {tab === "materiais" && (
              <Materials
                theme={theme} ownerId={ownerId} showToast={showToast} maxMaterials={plan?.max_materials}
                autoOpenNew={autoOpenTab === "materiais"} onConsumeAutoOpen={() => setAutoOpenTab(null)}
              />
            )}
            {tab === "produtos" && (
              <Products
                theme={theme} ownerId={ownerId} nicheId={nicheId} showToast={showToast} maxProducts={plan?.max_products}
                autoOpenNew={autoOpenTab === "produtos"} onConsumeAutoOpen={() => setAutoOpenTab(null)}
              />
            )}
            {tab === "kits" && <Kits theme={theme} ownerId={ownerId} nicheId={nicheId} showToast={showToast} maxProducts={plan?.max_products} />}
            {tab === "vendas" && <Sales theme={theme} ownerId={ownerId} showToast={showToast} />}
            {tab === "historico_vendas" && <SalesHistory theme={theme} showToast={showToast} />}
            {tab === "orcamentos" && <Quotes theme={theme} showToast={showToast} ownerName={profile.full_name} logoUrl={profile.logo_url} />}
            {tab === "relatorios" && <Reports theme={theme} />}
            {tab === "config" && (
              <SettingsPage
                theme={theme}
                ownerId={ownerId}
                nicheId={nicheId}
                showToast={showToast}
                logoUrl={profile.logo_url}
                storeName={profile.full_name}
                onLogoChange={(url) => setProfile((p) => ({ ...p, logo_url: url }))}
              />
            )}
            {tab === "admin" && isAdmin && <Admin theme={theme} />}
          </Suspense>
        </div>
      </div>

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: toast.kind === "err" ? theme.danger : theme.primary, color: "#fff", padding: "10px 18px", borderRadius: 8, fontSize: 13.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 8, boxShadow: "0 8px 24px rgba(0,0,0,.2)", zIndex: 60 }}>
          {toast.kind === "err" ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
          {toast.msg}
        </div>
      )}
    </div>
  );
}

function FullscreenMsg({ text }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#888", fontFamily: "sans-serif" }}>
      {text}
    </div>
  );
}
