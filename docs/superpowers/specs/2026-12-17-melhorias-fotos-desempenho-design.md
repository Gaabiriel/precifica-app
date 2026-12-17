# Melhorias: fotos leves, app mais rápido e salvamento confiável

Data: 2026-12-17

## Por quê

Em dezembro/2026 o Supabase (plano Free) bloqueou o projeto inteiro: **1,53 GB de
armazenamento** (limite 1 GB) e **7,27 GB de tráfego em cache** (limite 5 GB). O
banco é pequeno; o peso vem das fotos:

- As fotos são enviadas como saem do celular (3–5 MB cada), sem redução.
- Não existe miniatura: cada quadradinho de 38 px numa lista, cada card do
  catálogo público e cada item do orçamento baixa a foto original inteira.
- Nenhuma `<img>` usa `loading="lazy"`: o catálogo baixa todas as fotos de todos
  os produtos ao abrir.
- Foto removida de um produto/material, logo trocada e produto excluído deixam o
  arquivo no Storage para sempre (órfãos).

Além disso o app é um único arquivo JS de 1,56 MB (gzip 439 KB): a cliente que
abre o catálogo baixa também gráficos (recharts), gerador de PDF (jspdf,
html2canvas) e todas as telas internas.

O app é multi-nicho (SaaS): tudo aqui vale para todas as contas.

## Objetivos

1. Fotos novas ocupam ~10–20× menos e as telas carregam miniaturas.
2. Cada conta consegue otimizar as fotos que já enviou e apagar arquivos órfãos,
   sozinha, pela tela de Configurações (sem chave secreta, com o login dela).
3. O catálogo público baixa só o código e as imagens que mostra.
4. Salvar produto avisa se a ficha técnica ou os itens do kit não foram gravados.
5. Projeto com lint configurado e rodando limpo; testes e build passando.

## Não-objetivos

- Trocar de provedor (Supabase continua; ver conversa sobre planos).
- CDN de imagens com transformação sob demanda (Cloudinary, Supabase Image
  Transformations): custa mais e não é necessário nessa escala.
- Mudar o schema do banco. Nenhuma migração SQL é necessária.
- Reescrever telas ou mudar o visual.

## Anti-objetivos (seria falha mesmo "funcionando")

- Perder qualquer foto, ou deixar um produto apontando para um arquivo apagado.
- Quebrar fotos antigas que ainda não foram otimizadas.
- Piorar a qualidade visível das fotos no catálogo/carrossel/PDF.
- Bloquear o envio de foto num aparelho que não consegue reduzir (ex.: HEIC):
  nesse caso envia a original, como hoje.

## Restrições do projeto (verificadas no código)

- React 18 + Vite 5, sem roteador; `main.jsx` escolhe `PublicCatalog` (via
  `?catalogo=`) ou `App`. Abas em `App.jsx` com `tab` em estado.
- Supabase JS v2; bucket público `product-images`; caminho
  `<owner_id>/<uuid>.<ext>`; políticas de Storage permitem ao dono
  inserir/atualizar/apagar só na pasta dele (`schema.sql`).
- Fotos ficam como URLs públicas em `products.image_urls` (text[]),
  `materials.image_urls` (text[]), `profiles.logo_url`; legados
  `products.image_url` e `materials.image_url`.
- Orçamentos não guardam URL de foto: o PDF busca a foto atual do produto.
- Uploads hoje em: `Products.jsx`, `Kits.jsx`, `Materials.jsx` (fotos) e
  `SettingsPage.jsx` (logo).
- Testes: Vitest (`npm test`), só lógica pura. Sem jsdom/testing-library. Sem lint.
- Deploy: hospedagem estática a partir de `main`; variáveis
  `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (públicas por natureza).

## Abordagens consideradas

| Abordagem | Prós | Contras |
|---|---|---|
| **A. Reduzir no navegador ao enviar + miniatura por convenção de nome + otimizador em Configurações** (escolhida) | Custo zero, sem serviço novo, sem migração de banco; funciona para todas as contas; usa o login do próprio usuário | Fotos antigas só melhoram quando cada conta roda o otimizador |
| B. Supabase Image Transformations (`?width=`) | Nenhuma mudança no envio | Só em plano pago, cobrado por imagem; não reduz armazenamento |
| C. Mover fotos para Cloudflare R2 | Tráfego grátis | Nova conta/credenciais, precisa de backend para assinar upload; migração grande |

A escolha é A: resolve armazenamento e tráfego de uma vez, sem custo nem segredo.

## Desenho

### 1. Módulo de imagens (`src/images.js`)

- `compressImage(file)` → `{ main, thumb, ext }`: decodifica com
  `createImageBitmap` (fallback `<img>`), desenha em canvas:
  - principal: lado maior ≤ **1600 px**, qualidade 0,82;
  - miniatura: lado maior ≤ **480 px**, qualidade 0,75;
  - formato **WebP**; se o navegador devolver outro tipo no `toBlob`, usa JPEG.
  - Se a imagem já é menor que o limite, não amplia.
  - Falha de decodificação (HEIC em navegador sem suporte etc.) → lança erro
    tratável; quem chama envia o arquivo original como hoje.
- Nomes: `<owner>/<uuid>_m.<ext>` (principal) e `<owner>/<uuid>_t.<ext>`
  (miniatura). Upload com `cacheControl: "31536000"` (arquivo nunca muda: nome novo
  a cada envio).
- `thumbUrl(url)`: se a URL termina em `_m.webp|_m.jpg`, troca por `_t.`;
  senão devolve a URL original (fotos antigas continuam funcionando).
- `uploadImage(ownerId, file)` → URL pública da principal (ou da original no
  fallback). Usado por Products, Kits, Materials.
- `storagePathFromUrl(url)` → caminho dentro do bucket, ou `null` se a URL não é
  do bucket (não mexer em URL externa).
- Logo: reduz para lado maior ≤ 512 px mantendo **PNG** (transparência; o PDF
  remove fundo da logo). Sem miniatura.

### 2. Exibição

- Miniatura + `loading="lazy"` + `decoding="async"` em: `Thumb`, `MaterialThumb`,
  `QuoteThumb`, card e carrinho do catálogo público, produto destaque do Dashboard,
  pré-visualizações do formulário (56 px).
- Carrossel e lightbox: foto principal, `loading="lazy"`.
- PDF do orçamento (`loadThumb` em `quotePdf.js`): usa a miniatura (480 px ≥ 360 px
  que ele usa).

### 3. Otimizar fotos já enviadas (Configurações → card "Fotos")

Botão que, para a conta logada:

1. Lê produtos (inclusive excluídos, pois vendas antigas ainda mostram a foto),
   materiais e o perfil; junta todas as URLs referenciadas (`image_urls` e legados
   `image_url`, `logo_url`).
2. Para cada URL do bucket que **não** é `_m.`: baixa, comprime, envia principal +
   miniatura, troca a URL na linha (produto/material), grava a linha. Logo: reduz
   em PNG e troca `logo_url`.
3. **Só depois** que a linha foi gravada com sucesso, apaga o arquivo antigo. Falha
   em qualquer passo de uma foto: mantém a original e segue para a próxima.
4. Lista a pasta da conta no Storage e apaga arquivos que nenhuma linha referencia
   (órfãos), incluindo a miniatura `_t` de principais referenciadas, que é
   preservada. Antes de apagar, mostra quantos arquivos e quantos MB, e pede
   confirmação.
5. Mostra progresso ("12 de 140") e resultado (MB antes → depois, quantas falharam).

Detalhes (decididos depois da revisão do desenho):

- **Mesma URL em várias linhas** (produtos duplicados compartilham fotos): o plano
  é por URL; a URL nova substitui a antiga em todas as linhas que a usam, inclusive
  nas colunas legadas `image_url`. O arquivo antigo só é apagado quando todas
  essas linhas foram gravadas.
- **Tráfego:** baixar as originais custa uma vez o tamanho delas (~1,5 GB na conta
  principal), dentro dos 5 GB do ciclo. O processo pode ser **parado** e retomado
  (fotos já `_m.` são puladas).
- **Órfãos recentes:** arquivos com menos de **24 h** (`created_at` do Storage)
  nunca são apagados, pois podem ser de um formulário aberto e ainda não salvo.
- Os formulários **não** apagam arquivos ao remover/trocar foto: a mesma URL pode
  estar em outro produto; só a varredura, que enxerga todas as referências, apaga.

Pode ser rodado de novo sem dano (fotos já `_m.` são puladas). A lógica de "quais
URLs trocar / quais arquivos são órfãos" fica em funções puras testadas.

### 4. Código sob demanda

- `main.jsx`: `PublicCatalog` e `App` via `React.lazy` + `Suspense`.
- `App.jsx`: cada tela via `React.lazy`.
- `quotePdf.js`: `jspdf` e `html2canvas` com `import()` dentro de
  `downloadQuotePdf`.
- Meta: o catálogo público não carrega recharts/jspdf/html2canvas; aviso de chunk
  > 500 KB some ou fica só em chunk que não é do catálogo.

### 5. Salvamento confiável

- `saveProduct` (`data.js`): verificar erro dos `delete`/`insert` de
  `product_materials` e `product_kit_items` e devolver `{ error }`, para a tela
  mostrar "Erro ao salvar produto" em vez de sucesso silencioso.

### 6. Lint

- ESLint 9 (flat config) com `@eslint/js` recommended, `eslint-plugin-react-hooks`
  e `eslint-plugin-react-refresh` (padrão do Vite); script `npm run lint`.
- Corrigir erros reais apontados; regras puramente de estilo não entram.

## Testes e validação

- Unitários (Vitest): `thumbUrl`, `storagePathFromUrl`, nomes `_m`/`_t`,
  planejamento do otimizador (quais URLs trocar, quais arquivos são órfãos,
  substituição de URL em arrays), `saveProduct` devolvendo erro (Supabase mockado).
- Interface: Playwright contra o app em `vite` com Supabase falso (mesma técnica
  já usada no projeto; **fica fora do repositório**, pois instalar
  `@playwright/test` e navegadores no projeto pesa mais do que ajuda agora): enviar foto gera `_m`/`_t` com tamanhos
  reduzidos; listas usam `_t`; catálogo não baixa os chunks pesados; otimizador
  troca URLs e apaga antigas.
- `npm test`, `npm run lint`, `npm run build`.
- **Não validado de verdade:** o Supabase real (não há acesso daqui). O primeiro uso
  real do otimizador deve ser acompanhado.

## Decisões tomadas pelo construtor (podem ser revistas)

- 1600 px / 480 px, WebP com fallback JPEG, qualidades 0,82 / 0,75.
- Miniatura por convenção de nome, sem coluna nova.
- Órfãos apagados só com confirmação na tela.
- Otimizador manual (botão), não automático ao entrar.
