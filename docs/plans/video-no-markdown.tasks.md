# Vídeo no markdown: `![…](/api/files/<id>)` de vídeo vira player

Pedido do JV (14/12/2026, repassado pelo master): "Na página criada não é possível colocar o reprodutor de vídeo, pra que ele mostre ali sem ter que sair da página".

**Medido no código (`main` em `8f0a450e`, 14/12/2026):**
- **O que já existe e não muda:**
  - **Nó de vídeo:** o editor já tem o nó `Media` (`lib/document-schema.ts:1234-1450`, registrado em `:1516`). Para `src` no formato `/api/files/<id>`, ele gera `<video src controls preload="metadata" class="media-block">` (`:1367-1380`).
  - **Sanitizador:** é o `sanitize-html` de `cleanHtml` (`lib/document-server.ts:98-361`), e não o dompurify. Ele já permite `video` (`:111-112`) e os atributos `src`, `controls` e `preload` (`:286-287`).
  - **Reescrita no /share:** `publishedHtml` (`lib/publication.ts:520-524`) troca `src` e `href` de **qualquer** tag de `/api/files/<id>` para `/api/share/<token>/files/<id>`, só para arquivo que a publicação serve.
  - **Range:** a rota responde `Accept-Ranges` e 206 (`lib/file-response.ts:61`, `:66-91`).
- **Onde está a falta:** o markdown vira HTML em `markdownToRawHtml` (`lib/markdown-html.ts:288`, com o `marked`). O renderer de imagem (`:419-425`) sempre gera `<img>`, sem olhar o tipo do arquivo. Um `![](…mp4)` vira uma imagem quebrada.
- **Por onde esse markdown entra:**
  - o MCP: `create_page`, `append_to_page` e `update_page` passam por `mcpMarkdownHtml` (`lib/mcp-blocks.ts:81`, que chama `markdownToHtmlAsync` na `:150`), com o resolvedor assíncrono de `lib/mcp.ts:498-532`;
  - a API REST `document.markdown.apply` (`lib/api.ts:3061`).
- **Só `video/mp4` e `video/webm` tocam no navegador:** são os únicos tipos de vídeo servidos inline (`lib/file-response.ts:49-51`). Um `.mov` (`video/quicktime`) sai como download e não tocaria num player.
- **A volta também perde o vídeo:** a exportação para markdown escreve o nó de vídeo como link `[Video](url)` (`lib/markdown.ts:687-698`). Um agente que lê a página com `read_page` e a regrava com `update_page` troca o player por um link.

**Decisão pelo recomendado (backlog, 14/12/2026):**
- Só `video/mp4` e `video/webm` viram player. Outro `video/*` continua como hoje.
- Para desfazer: ampliar a lista na VM-001.1 e servir o tipo inline em `lib/file-response.ts`.

**Quem executa:** este repositório não tem esteira (`.esteira/`) nem gates do trilho. Quem executa é a sessão que o master indicar, à mão ou pelo Codex, seguindo o `CONTRIBUTING.md:22-28`:
- testes em `tests/*.test.ts`;
- `npm run check:fast`, `npm run typecheck` e `npm test` antes do push;
- base `main`.

### VM-001.1 — `![…](/api/files/<id>)` de um vídeo mp4 ou webm vira o player, no editor e no /share
**Depende de:** — nenhuma.
**Arquivos:** `lib/markdown-html.ts` (o renderer de imagem); o resolvedor do MCP e o da API, que conhecem o arquivo (`lib/mcp.ts`, `lib/mcp-blocks.ts`, `lib/api.ts`); os testes em `tests/mcp-files.test.ts` e `tests/share-links.test.ts`.

- [ ] **Comportamento:**
  - Um `![alt](/api/files/<id>)` de um arquivo do próprio workspace com `mime` `video/mp4` ou `video/webm` (coluna `mime` da tabela `files`, `lib/db.ts:3883`) é gravado como o nó `Media` de vídeo.
  - O HTML salvo traz `<video src="/api/files/<id>" controls preload="metadata">` e não traz `<img>`.
  - O caminho do MCP e o da API REST dão o mesmo resultado.
  - O que não é vídeo mp4 ou webm continua exatamente como hoje.
- [ ] **O como fica com o executor.** Uma restrição: o tipo vem do registro do arquivo no banco, nunca da extensão da URL.
- [ ] **Testes, com estes nomes exatos:**
  - `VM-001.1 mp4 do workspace vira player` (em `tests/mcp-files.test.ts`): `create_page` com `![demo](/api/files/<id de um mp4>)` grava `<video` com esse `src` e `controls`, sem `<img`.
  - `VM-001.1 imagem continua img` (no mesmo arquivo): o mesmo com um png grava `<img>`, como no teste de `:101-118`.
  - `VM-001.1 link de fora nao vira player` (no mesmo arquivo):
    - `![x](https://exemplo.com/x.mp4)` não gera `<video>`;
    - um `/api/files/<id>` de `video/quicktime` também não gera.
  - `VM-001.1 mp4 vira player no share sem login` (em `tests/share-links.test.ts`):
    - a página publicada responde, sem sessão, com `<video src="/api/share/<token>/files/<id>"`;
    - o `GET` desse endereço com `Range: bytes=0-1` responde `206` e `Content-Type: video/mp4`.
  - **Rodar os quatro antes da mudança:** o primeiro e o quarto ficam vermelhos; o segundo e o terceiro já passam e são guardas.

verify: `for caso in "VM-001.1 mp4 do workspace vira player" "VM-001.1 imagem continua img" "VM-001.1 link de fora nao vira player"; do o=$(node --import tsx --import ./tests/helpers/cleanup.mjs --test --test-name-pattern="^${caso}$" tests/mcp-files.test.ts 2>&1) || exit 1; grep -Eq "^# pass 1$" <<<"$o" || exit 1; done && o=$(node --import tsx --import ./tests/helpers/cleanup.mjs --test --test-name-pattern="^VM-001.1 mp4 vira player no share sem login$" tests/share-links.test.ts 2>&1) && grep -Eq "^# pass 1$" <<<"$o" && npm run typecheck`

### VM-001.2 — Ler e regravar a página pelo MCP mantém o player
**Depende de:** VM-001.1.
**Arquivos:** `lib/markdown.ts` (exportação do nó `media`, `:687-698`); `tests/markdown-export.test.ts`.

- [ ] **Comportamento:**
  - A exportação para markdown escreve o vídeo de `/api/files/<id>` como `![<título>](<url>)`, e não como link.
  - Uma página com player lida por `read_page` e regravada por `update_page` continua com o player.
  - Áudio e embed externo continuam como hoje.
- [ ] **Teste:** `VM-001.2 video sobrevive a ida e volta pelo markdown`. Página com o nó de vídeo, depois exportar, depois importar pelo caminho do MCP: o `<video>` continua, com o mesmo `src`.

verify: `o=$(node --import tsx --import ./tests/helpers/cleanup.mjs --test --test-name-pattern="^VM-001.2 video sobrevive a ida e volta pelo markdown$" tests/markdown-export.test.ts 2>&1) && grep -Eq "^# pass 1$" <<<"$o" && npm run typecheck`

**Fora deste plano:**
- Colar markdown no editor usa outro conversor (`lib/chat-paste.ts:48`).
- Importar `.md` também usa outro parser (`lib/document-server.ts:661`). Os importadores Obsidian e Bookstack já criam vídeo pelo mime (`lib/importers/write.ts:944-951`).
- Quem quiser player nesses caminhos abre task própria.
- A ferramenta MCP `upload_file` devolve link, e não `![]`, para arquivos que não são imagem (`lib/mcp-files.ts:178,190`). O agente precisa escrever `![]` para o vídeo. Mudar essa resposta é outra decisão.
