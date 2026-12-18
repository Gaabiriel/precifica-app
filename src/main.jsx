import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import { lazyWithReload } from "./lazyWithReload.js";

// Cada entrada carrega só o que usa: o catálogo público (clientes, sem login)
// não baixa o app inteiro, e o app não baixa o catálogo.
const App = lazyWithReload(() => import("./App.jsx"), "App");
const PublicCatalog = lazyWithReload(() => import("./pages/PublicCatalog.jsx"), "PublicCatalog");

// PWA/service worker desativado por enquanto: estava servindo telas antigas
// em cache (inclusive o HTML) e mascarando mudanças de verdade durante o
// desenvolvimento. Isso aqui garante que qualquer service worker/cache já
// instalado em algum navegador seja removido automaticamente na próxima
// visita, sem precisar o usuário limpar nada manualmente.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister()));
  if (window.caches) caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
}

// ?catalogo=<endereço> abre o catálogo público do vendedor (sem login).
// Usa parâmetro em vez de caminho (/c/...) pra funcionar em qualquer
// hospedagem sem precisar configurar redirecionamento.
const catalogSlug = new URLSearchParams(window.location.search).get("catalogo");

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      {catalogSlug ? <PublicCatalog slug={catalogSlug} /> : <App />}
    </Suspense>
  </React.StrictMode>
);
