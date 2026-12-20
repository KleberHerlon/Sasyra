# Contribuindo com o SASYRA

## Regra fixa de branches (OBRIGATÓRIA)

> **Nenhuma alteração vai direto para `main`.** `main` é PRODUÇÃO
> (`https://sasyra.com.br`).

Fluxo obrigatório para toda e qualquer mudança:

1. **`develop`** — faça a alteração e teste localmente (`npm run dev` + `npm test`).
2. **Deploy em staging** — ao dar push/merge em `develop`, o GitHub Actions publica
   automaticamente no ambiente de teste: **https://sasyra-staging.relatos.workers.dev**
3. **Validação / QA** — teste no ambiente de staging (não em produção).
4. **PR `develop -> main`** — abra o pull request e aguarde aprovação.
5. **Deploy em produção** — ao mergear o PR, o GitHub Actions publica em
   produção (`https://sasyra.com.br`, com redirect `www -> apex`).

### Branches

| Branch | Ambiente | URL | Deploy |
|--------|----------|-----|--------|
| `main` | PRODUÇÃO | https://sasyra.com.br | automático (`.github/workflows/deploy-cloudflare.yml`) |
| `develop` | TESTE (staging) | https://sasyra-staging.relatos.workers.dev | automático (`.github/workflows/deploy-cloudflare.yml`) |

## Ambientes Cloudflare

- **Produção**: Worker `sasyra-app` (rotas `sasyra.com.br` + `www.sasyra.com.br`).
- **Staging**: Worker `sasyra-staging` (apenas `*.workers.dev`, definido em
  `[env.staging]` no `wrangler.toml`), com `BILLING_MODE = "test"`.

> ⚠️ **Atenção com dados:** o ambiente de staging **compartilha o mesmo Supabase
> (`Sasyra-prod`)**. Testar no staging lê/escreve **dados reais de produção**.
> Evite criar/apagar pacientes reais durante os testes. Quando necessário, crie
> um projeto Supabase separado para o staging.

## Secrets do GitHub Actions (necessários)

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

## Comandos

- `npm run dev` — servidor Vite local.
- `npm test` — gate de verificação (vitest).
- `npm run build` — build de produção (`dist/`).
- `npx wrangler deploy` — publica em PRODUÇÃO (use com cuidado).
- `npx wrangler deploy --env staging` — publica no STAGING.
