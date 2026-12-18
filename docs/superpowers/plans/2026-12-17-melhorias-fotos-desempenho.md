# Fotos leves, app mais rápido e salvamento confiável — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduzir drasticamente armazenamento e tráfego de fotos no Supabase, carregar só o código necessário (principalmente no catálogo público), fazer o salvamento de produto avisar falhas e adicionar lint.

**Architecture:** Um módulo `src/images.js` reduz fotos no navegador (principal `_m` + miniatura `_t`, WebP com fallback JPEG) e expõe helpers puros de URL. As telas passam a mostrar miniaturas com `loading="lazy"`. Um módulo `src/photoOptimizer.js` (lógica pura + executor) alimenta um card em Configurações que reprocessa fotos antigas e apaga arquivos órfãos. Páginas e libs pesadas passam a ser carregadas sob demanda.

**Tech Stack:** React 18, Vite 5, Supabase JS v2 (Storage bucket `product-images`), Vitest 2, ESLint 9.

**Spec:** `docs/superpowers/specs/2026-12-17-melhorias-fotos-desempenho-design.md`

## Global Constraints

- Nenhuma migração SQL; nenhuma coluna nova.
- Bucket: `product-images`; caminho de arquivo sempre `<owner_id>/...`.
- Principal: lado maior ≤ **1600 px**, qualidade **0,82**; miniatura: lado maior ≤ **480 px**, qualidade **0,75**; formato `image/webp`, fallback `image/jpeg` (extensão `jpg`) quando `toBlob` não devolver webp.
- Nomes: `<owner>/<uuid>_m.<ext>` e `<owner>/<uuid>_t.<ext>`; upload com `cacheControl: "31536000"`.
- Logo: lado maior ≤ **512 px**, PNG, sem miniatura.
- Órfãos com menos de **24 h** nunca são apagados.
- Falha ao reduzir → envia o arquivo original (comportamento atual). Nunca bloquear o envio.
- App multi-nicho: textos neutros, nada específico de uma conta.
- Textos de UI em português do Brasil.
- Nunca usar a chave `service_role`; tudo com o login do usuário (RLS).
- Arquivos do repo usam CRLF no working copy; preserve o fim de linha ao editar.
- Não fazer `git add -A`/`git add .` (há arquivos sensíveis não versionados em `src/`). Implementadores **não** commitam; o coordenador commita por tarefa.

## Review Focus

- Foto do iPhone (HEIC) num navegador que não decodifica: o envio deve cair no original e a foto aparecer, sem erro.
- Mesma URL em dois produtos (produto duplicado): otimizar troca nos dois; nenhum arquivo apagado enquanto alguma linha ainda o referencia.
- Foto antiga (sem `_m`) em lista/catálogo/PDF: continua aparecendo (thumbUrl devolve a original).
- URL que não é do bucket (link externo colado no banco): otimizador e varredura ignoram, nunca apagam.
- Otimizador interrompido no meio (Parar, aba fechada, erro de rede): o que foi trocado fica consistente; rodar de novo continua de onde parou.

---

### Task 1: Módulo de imagens

**Files:**
- Create: `src/images.js`
- Test: `src/images.test.js`

**Interfaces:**
- Produces (todas exportadas de `src/images.js`):
  - `BUCKET = "product-images"`, `MAIN_MAX = 1600`, `THUMB_MAX = 480`, `LOGO_MAX = 512`
  - `isOptimizedUrl(url: string|null): boolean` — true se o caminho (sem query) termina em `_m.webp` ou `_m.jpg`
  - `thumbUrl(url: string|null): string|null` — troca o `_m.` final por `_t.` (preservando query); senão devolve `url` inalterada
  - `storagePathFromUrl(url: string|null): string|null` — caminho dentro do bucket a partir de URL pública `…/storage/v1/object/public/product-images/<path>` (sem query, decodificado); `null` para qualquer outra URL
  - `variantPaths(ownerId: string, id: string, ext: "webp"|"jpg"): { main: string, thumb: string }`
  - `async makeVariants(file: Blob): Promise<{ main: Blob, thumb: Blob, ext: "webp"|"jpg" }>` — lança se não decodificar
  - `async uploadVariants(ownerId: string, variants): Promise<{ url: string|null, error: object|null }>` — envia `_m` e `_t`, devolve URL pública da principal; se a miniatura falhar, apaga a principal e devolve erro
  - `async uploadImage(ownerId: string, file: File): Promise<{ url: string|null, error: object|null }>` — `makeVariants` + `uploadVariants`; se `makeVariants` lançar, envia o original em `<owner>/<uuid>.<ext original>` (como hoje)
  - `async uploadLogo(ownerId: string, file: File): Promise<{ url: string|null, error: object|null }>` — PNG ≤ 512 px em `<owner>/logo-<uuid>.png`; fallback original
  - `async resizeToBlob(source: Blob, maxSide: number, type: string, quality?: number): Promise<Blob>` — usado pelo logo e pelo otimizador

- [ ] **Step 1: Write the failing tests** (`src/images.test.js`, `vi.mock("./supabaseClient", () => ({ supabase: {} }))`), com `const U = "https://x.supabase.co/storage/v1/object/public/product-images/"`:
  - `isOptimizedUrl(U+"o/a_m.webp") === true`, `isOptimizedUrl(U+"o/a_m.jpg?t=1") === true`, `isOptimizedUrl(U+"o/a.jpg") === false`, `isOptimizedUrl(null) === false`
  - `thumbUrl(U+"o/a_m.webp") === U+"o/a_t.webp"`, `thumbUrl(U+"o/a_m.jpg?v=2") === U+"o/a_t.jpg?v=2"`, `thumbUrl(U+"o/foto_m.png") === U+"o/foto_m.png"` (só webp/jpg), `thumbUrl(U+"o/a.jpeg") === U+"o/a.jpeg"`, `thumbUrl(null) === null`
  - `storagePathFromUrl(U+"o/a%20b.jpg?x=1") === "o/a b.jpg"`, `storagePathFromUrl("https://outro.com/a.jpg") === null`, `storagePathFromUrl("https://x.supabase.co/storage/v1/object/public/outro-bucket/o/a.jpg") === null`
  - `variantPaths("o", "id", "webp")` deep-equals `{ main: "o/id_m.webp", thumb: "o/id_t.webp" }`

- [ ] **Step 2: Run** `npx vitest run src/images.test.js` — Expected: FAIL (módulo não existe)

- [ ] **Step 3: Implement `src/images.js`** — `resizeToBlob` decodifica com `createImageBitmap(source)` e cai para `<img>` + object URL se não existir/falhar; escala para caber em `maxSide` sem ampliar; `canvas.toBlob(type, quality)`; `makeVariants` pede `image/webp` e, se o blob voltar com outro `type`, refaz as duas em `image/jpeg`. Uploads via `supabase.storage.from(BUCKET).upload(path, blob, { contentType, cacheControl: "31536000" })` e `getPublicUrl`; ids com `crypto.randomUUID()`.

- [ ] **Step 4: Run** `npx vitest run` — Expected: todos passam.

---

### Task 2: Envio e exibição com miniaturas

**Files:**
- Modify: `src/pages/Products.jsx` (`uploadImages`, pré-visualização 56 px)
- Modify: `src/pages/Kits.jsx` (`uploadImages`, pré-visualização)
- Modify: `src/pages/Materials.jsx` (`uploadImages`, `MaterialThumb`, pré-visualização)
- Modify: `src/components/ui.jsx` (`Thumb`, `Carousel`, `Lightbox`, imagem do `MaterialDetailModal`)
- Modify: `src/pages/Quotes.jsx` (`QuoteThumb`)
- Modify: `src/pages/PublicCatalog.jsx` (card e carrinho)
- Modify: `src/pages/Dashboard.jsx` (produto destaque)

**Interfaces:**
- Consumes: `uploadImage`, `thumbUrl` de `src/images.js`.

- [ ] **Step 1:** Nas três telas, `uploadImages` passa a chamar `uploadImage(userData.user.id, file)` por arquivo e acumular `url` quando `!error` (mantém limite `MAX_IMAGES` e o estado `uploading`).
- [ ] **Step 2:** Imagens pequenas (Thumb, MaterialThumb, QuoteThumb, pré-visualizações do formulário, card e carrinho do catálogo, destaque do Dashboard) usam `src={thumbUrl(url)}`; Carousel e Lightbox continuam com a URL principal. Todas essas `<img>` ganham `loading="lazy" decoding="async"`, exceto a imagem do Lightbox (já está à vista).
- [ ] **Step 3: Run** `npx vitest run` e `npx vite build` — Expected: passam.

---

### Task 3: Otimizador de fotos e logo reduzida (Configurações)

**Files:**
- Create: `src/photoOptimizer.js`
- Test: `src/photoOptimizer.test.js`
- Modify: `src/pages/SettingsPage.jsx` (novo card "Fotos"; `uploadLogo` passa a usar `uploadLogo` de `images.js`)

**Interfaces:**
- Consumes: `BUCKET`, `isOptimizedUrl`, `storagePathFromUrl`, `variantPaths`, `makeVariants`, `uploadVariants`, `resizeToBlob`, `LOGO_MAX`, `uploadLogo` de `src/images.js`.
- Produces (`src/photoOptimizer.js`):
  - Tipo `Ref = { table: "products"|"materials"|"profiles", id: string, column: "image_urls"|"image_url"|"logo_url" }`
  - `collectReferences({ products, materials, profile }): Map<string, Ref[]>` — URLs de `image_urls` (array), `image_url` e `logo_url`; ignora vazios
  - `urlsToOptimize(refs: Map): string[]` — URLs do bucket (`storagePathFromUrl` não nulo), não otimizadas, que **não** são de `logo_url`
  - `logoToOptimize(refs: Map): string|null` — a URL de `logo_url` se for do bucket e o arquivo não terminar em `.png` com nome `logo-…` já reduzido (regra: otimiza se o caminho não começa com `<owner>/logo-r-`); logo reduzida é gravada como `<owner>/logo-r-<uuid>.png`
  - `patchFor(row: object, column: string, oldUrl: string, newUrl: string): object` — `{ image_urls: [...] }` com toda ocorrência trocada, ou `{ [column]: newUrl }` para coluna simples
  - `findOrphans(files: {name, created_at, metadata?: {size}}[], ownerId: string, referencedUrls: Iterable<string>, now: Date): { path: string, size: number }[]` — arquivos da pasta cujo caminho não é referenciado; preserva `_t` cujo `_m` correspondente é referenciado; ignora `created_at` com menos de 24 h; ignora entradas sem `created_at`/pastas
  - `async loadAccountImages(ownerId): Promise<{ products, materials, profile }>` — `select("id, image_urls, image_url")` de `products` e `materials` com `.eq("owner_id", ownerId)` (inclui excluídos), `profiles` `select("id, logo_url").eq("id", ownerId).single()`
  - `async optimizePhotos({ ownerId, onProgress(done, total), shouldStop(): boolean }): Promise<{ converted: number, failed: number, stopped: boolean }>` — por URL: baixa (`fetch`), `makeVariants`, `uploadVariants`, aplica `patchFor` em **cada** `Ref` (update por linha), e só se todas as linhas gravarem apaga o arquivo antigo (`remove([path])`); qualquer falha nessa URL: apaga as variantes recém-enviadas, conta `failed`, segue. Depois das fotos, a logo (mesmo esquema, `resizeToBlob(blob, LOGO_MAX, "image/png")`).
  - `async listOrphans(ownerId): Promise<{ path: string, size: number }[]>` — lista a pasta com paginação (`list(ownerId, { limit: 1000, offset })`), recarrega referências, chama `findOrphans`
  - `async deleteFiles(paths: string[]): Promise<{ error }>` — `remove` em lotes de 100

- [ ] **Step 1: Write the failing tests** (`src/photoOptimizer.test.js`, supabase mockado) com `U` como na Task 1:
  - `collectReferences` com produto `{id:"p1", image_urls:[U+"o/a.jpg"], image_url:U+"o/a.jpg"}`, produto `{id:"p2", image_urls:[U+"o/a.jpg"]}`, material `{id:"m1", image_urls:[], image_url:null}`, profile `{id:"o", logo_url:U+"o/logo-1.png"}` → mapa com `U+"o/a.jpg"` → 3 refs (p1/image_urls, p1/image_url, p2/image_urls) e a logo → 1 ref profiles/logo_url
  - `urlsToOptimize` desse mapa somado a `U+"o/b_m.webp"` e `"https://externo.com/c.jpg"` → `[U+"o/a.jpg"]`
  - `patchFor({image_urls:[A,B,A]}, "image_urls", A, N)` → `{ image_urls: [N,B,N] }`; `patchFor({image_url:A}, "image_url", A, N)` → `{ image_url: N }`
  - `findOrphans` com `now = new Date("2026-12-17T12:00:00Z")` e arquivos `o/a.jpg` (referenciado, antigo), `o/b.jpg` (não referenciado, `created_at` 2026-12-10, size 100), `o/c.jpg` (não referenciado, `created_at` 2026-12-17T06:00Z), `o/d_m.webp` (referenciado) e `o/d_t.webp` (não referenciado, antigo), `o/e_t.webp` (sem `_m` referenciado, antigo, size 5) → `[{path:"o/b.jpg", size:100}, {path:"o/e_t.webp", size:5}]` (`files[].name` vem sem a pasta, como o Supabase devolve: `"a.jpg"` etc.)
  - `logoToOptimize`: `U+"o/logo-1.png"` → essa URL; `U+"o/logo-r-2.png"` → `null`

- [ ] **Step 2: Run** `npx vitest run src/photoOptimizer.test.js` — Expected: FAIL

- [ ] **Step 3: Implement `src/photoOptimizer.js`** conforme as assinaturas.

- [ ] **Step 4: Card "Fotos" em `SettingsPage.jsx`** (mesmo estilo dos outros cards, `ownerId` já existe na página):
  - Texto curto: o app reduz fotos novas automaticamente; aqui dá pra reduzir as já enviadas e apagar arquivos que nenhum produto usa.
  - Botão **"Otimizar fotos"** → `optimizePhotos`, mostra "Otimizando 12 de 140…" e botão **"Parar"**; ao fim, toast com `converted`/`failed` (e "parado" se `stopped`).
  - Botão **"Procurar arquivos sem uso"** → `listOrphans`; se houver, mostra "N arquivos sem uso (X MB)" e botão **"Apagar"** que pede `window.confirm` e chama `deleteFiles`; se não houver, "Nenhum arquivo sem uso."
  - `uploadLogo` da página passa a usar `uploadLogo(ownerId, file)` de `images.js` (mantém toasts e `updateProfileLogo`).

- [ ] **Step 5: Run** `npx vitest run` e `npx vite build` — Expected: passam.

---

### Task 4: Código sob demanda

**Files:**
- Modify: `src/main.jsx`, `src/App.jsx`, `src/quotePdf.js`

**Interfaces:**
- Consumes: `thumbUrl` de `src/images.js`.

- [ ] **Step 1:** `main.jsx`: `const App = lazy(() => import("./App.jsx"))`, `const PublicCatalog = lazy(() => import("./pages/PublicCatalog.jsx"))`, render dentro de `<Suspense fallback={null}>`; mantém o bloco que remove service worker.
- [ ] **Step 2:** `App.jsx`: todas as telas (exceto `Login`) com `React.lazy`; o ponto onde a tela é renderizada fica dentro de `<Suspense>` com um fallback discreto (reaproveite `Spinner` de `components/ui.jsx` se encaixar).
- [ ] **Step 3:** `quotePdf.js`: remover imports estáticos de `jspdf` e `html2canvas`; dentro de `downloadQuotePdf`, `const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([import("jspdf"), import("html2canvas")])`. O carregamento de fotos dos itens (`loadThumb(l.image_url)`) passa a usar `thumbUrl(l.image_url)`.
- [ ] **Step 4: Verify** `npx vite build`: existe um chunk separado contendo `PublicCatalog`; `jspdf`/`html2canvas`/`recharts` não estão no chunk de entrada (`dist/assets/index-*.js`, confira com `grep -l "html2canvas" dist/assets/*.js`). `npx vitest run` passa.

---

### Task 5: Salvar produto avisa falha na ficha/kit

**Files:**
- Modify: `src/data.js` (`saveProduct`)
- Test: `src/data.test.js`

**Interfaces:**
- Produces: `saveProduct(ownerId, nicheId, p) → Promise<{ error: object|null }>` (mesma assinatura; agora devolve erro de qualquer etapa).

- [ ] **Step 1: Write the failing tests** em `src/data.test.js`: substitua o mock de supabase por um falso controlável (cada `from(table)` devolve um builder encadeável cujo `await` resolve `{ data, error }` configurado por tabela/operação). Casos:
  - `saveProduct("o","n",{ id:"p", name:"X", bom:[{material_id:"m", qty:1}] })` com `insert` em `product_materials` devolvendo `{ error: { message: "x" } }` → resultado `{ error: { message: "x" } }`
  - mesmo com `delete` em `product_kit_items` falhando → devolve esse erro e **não** chama insert de kit
  - tudo ok → `{ error: null }`
  - os testes existentes de `usageForSave`/`unitsToDeduct` continuam passando
- [ ] **Step 2: Run** `npx vitest run src/data.test.js` — Expected: FAIL nos novos.
- [ ] **Step 3: Implement**: em `saveProduct`, checar `error` de cada `delete`/`insert` e retornar `{ error }` no primeiro que falhar.
- [ ] **Step 4: Run** `npx vitest run` — Expected: passam.

---

### Task 6: Lint

**Files:**
- Create: `eslint.config.js`
- Modify: `package.json` (devDependencies + script `"lint": "eslint ."`), `package-lock.json`, e arquivos `src/` com erros reais

- [ ] **Step 1:** `npm install -D eslint@9 @eslint/js@9 globals eslint-plugin-react-hooks@5 eslint-plugin-react-refresh` (versões fixas que existirem).
- [ ] **Step 2:** `eslint.config.js` flat: ignora `dist`, `node_modules`, `docs`; arquivos `**/*.{js,jsx}` com `ecmaVersion: "latest"`, `sourceType: "module"`, `ecmaFeatures.jsx`, globals `browser` (+ `node` em `vite.config.js`, `vitest` globals nos `*.test.js` não são necessários pois importam de `vitest`); regras: `js.configs.recommended`, `react-hooks` recommended, `react-refresh/only-export-components` como `warn`, `no-unused-vars` como `warn` com `varsIgnorePattern: "^[A-Z_]"` e `argsIgnorePattern: "^_"`.
- [ ] **Step 3: Run** `npm run lint` e corrigir todos os **erros** (warnings podem ficar; listar quantos sobraram). Não mudar comportamento.
- [ ] **Step 4: Run** `npm run lint`, `npx vitest run`, `npx vite build` — Expected: lint sem erros, testes e build passam.

---

### Task 7 (coordenador): Verificação de interface e entrega

- [ ] Playwright (global do usuário) contra `npx vite --port 5199` com Supabase falso fora do repo: enviar uma foto em Produtos gera upload `_m.webp` + `_t.webp` menores que o original; listas usam `_t`; catálogo público não baixa chunk com `html2canvas`/`recharts`; otimizador troca URL em duas linhas que compartilham a foto e apaga a antiga; órfão recente não aparece; PDF do orçamento continua gerando.
- [ ] `npm test`, `npm run lint`, `npm run build`.
- [ ] Revisão final do branch inteiro; commit e push para `main`.
