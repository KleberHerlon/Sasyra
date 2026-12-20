# Handoff — Trial Staging (2026-12-20)

> Contexto para outro modelo/agente continuar o trabalho sem perder estado.
> Branch: **develop**. NÃO abrir PR para `main`. NÃO tocar produção.

## Regras duras (não negociáveis)

- **Uma tentativa só** por validação de trial. trial01 já está em **2 de 5** avaliações.
- **trial02** reservado para testar "estourar 5 → só leitura".
- **trial03** está bloqueado por limite de e-mail (não usar).
- Proibido abrir PR para `main` ou tocar produção até o gate de staging passar.

## Estado atual

- O que **PASSOU** (não mexer): gates de WhatsApp/PDF no relatório e na evolução por
  sessão no trial, "Copiar texto" e "Exportar .txt" liberados, ativação do 2º módulo
  pelo dashboard (cards "Disponível" clicáveis), Assinatura sem "Cobrança mensal" no
  trial, ativação de módulo via RPC `sasyra_activate_module` (token Supabase Staging).
- **BO RESTANTE (único)**: IA em falha ainda consome 1 crédito. Sintoma reproduzido:
  - trial01, saldo antes `3 de 5` → 1 tentativa Ortopedia → erro "Instabilidade
    temporária — nenhum crédito descontado" → após reload `2 de 5` e
    `/api/tokens` mostra **3 análises**.
  - Ou seja, há um caminho gravando `ai_analyses` + `subscriptions.ai_analyses_used`
    mesmo com resposta inválida/falha, **fora do `recordAIUsage` já gateado** OU o
    Worker de staging está com código antigo.

## Commits (develop)

```
61c06b7 fix: IA falha nunca consome crédito (servidor+cliente) e gates do trial   (último)
1e7317a chore: adiciona supabase/staging_schema.sql
bf05564 chore: staging usa Supabase separado + script de schema de staging
eaa2703 fix: trava de leitura do Trial + fallback IA sem consumir crédito
d63737c chore: ambiente de staging + workflow deploy-cloudflare
```

## Deploys

- Preview staging: **https://sasyra-staging.relatos.workers.dev**
- Deploy só em `develop` via workflow `deploy-cloudflare.yml` (job `deploy-staging`).
- Worker Cloudflare: `sasyra-staging` (última versão vista: `04dba7db-…` no deploy
  `50645640054` do commit `61c06b7`).
- Supabase **STAGING**: `https://zyvmynwwicmpnmamroyx.supabase.co` (NUNCA produção
  `zgnsookkucnygvlpnfhf`).

## Arquitetura (ponta a ponta)

```
Frontend React/Vite (SPA)
  ├─ src/screens/Orthopedics.jsx  → runAI() → analyzeClinicalSnapshot()
  ├─ src/core/ai/aiService.js     → analyzeClinicalSnapshot (check/commit de cota)
  ├─ src/lib/aiClient.js          → runAIAnalysis (proxy → gemini direto → deepseek)
  │    └─ valida com src/core/ai/aiValidation.js (isValidAiText / stripRawUrls)
  └─ src/hooks/useSubscription.js → consumeAI/consumeTrialEvaluation (localStorage)

Worker Cloudflare (worker/index.js)
  └─ POST /api/anthropic
       ├─ verifyAuthAndQuota (authQuotaService.js) — LÊ cota, não grava
       ├─ loop providers (Gemini → DeepSeek)
       ├─ if (!result || !isValidAiText(result.text)) → 503 SEM gravar
       └─ recordAIUsage (authQuotaService.js) → grava subscriptions.ai_analyses_used
          + INSERT ai_analyses  ← ÚNICO ponto que escreve no Supabase

Supabase Staging (Postgres + RLS)
  ├─ tabela subscriptions (ai_analyses_used, trial_evaluations_used)
  ├─ tabela ai_analyses (append-only)
  └─ RPC sasyra_activate_module / sasyra_migrate_from_localstorage

server/proxy.js = proxy Express para dev local e Vercel api/index.js (mesma regra)
```

## Secrets (SOMENTE nomes, nunca valores)

- GitHub Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
  `VITE_SUPABASE_URL_STAGING`, `VITE_SUPABASE_ANON_KEY_STAGING`.
- Worker `sasyra-staging` (via `wrangler secret put --env staging`): `SUPABASE_URL`,
  `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`.

## Comandos

```powershell
npm test                                   # vitest run (862 testes)
npm run build                              # vite build
npx vitest run src/core/__tests__/cloudflareWorker.test.js   # testes do worker
gh workflow run deploy-cloudflare.yml --ref develop -R KleberHerlon/Sasyra
gh run watch <runId> --exit-status -R KleberHerlon/Sasyra
Invoke-RestMethod "https://sasyra-staging.relatos.workers.dev/api/health"
```

## Hipóteses para o BO de IA (por ordem de probabilidade)

1. **Worker staging com código antigo** — o deploy `50645640054` "sucedeu" mas pode
   não ter re-empacotado `worker/index.js` (caching do `wrangler-action` ou assets).
   → Prova: adicionar marcador de versão no `/api/health` e conferir.
2. **Resultado "válido" que o frontend rejeita** — Gemini retorna texto >60 chars mas
   o frontend trata como falha por outro motivo (ex.: `runAIAnalysis` caindo em
   `callProxy` com shape inesperado). Verificar logs do Worker (`[observability]`).
3. **Outro caminho gravando** — revisar `recordAIUsage`/`ai_analyses` em todo o repo
   (já grepado: só worker/index.js:441 e server/proxy.js:306, ambos gateados).

## Arquivos relevantes

- `worker/index.js` (consumo no Worker + `/api/health` + `/api/tokens`)
- `server/authQuotaService.js` (`verifyAuthAndQuota` + `recordAIUsage`)
- `server/proxy.js` (proxy dev/Vercel)
- `src/core/ai/aiValidation.js` (isValidAiText / stripRawUrls — compartilhado)
- `src/lib/aiClient.js`, `src/core/ai/aiService.js`, `src/core/ai/useClinicalAI.js`
- `src/screens/Orthopedics.jsx` (runAI + quotaHandler)
- `src/components/ModuleEnhancer.jsx` (useEnhancer/quotaHandler das outras áreas)
- `src/hooks/useSubscription.js` (consumeAI/consumeTrialEvaluation/refreshFromServer)
- `supabase/staging_schema.sql` (schema completo staging, idempotente)

## Riscos

- Consumir crédito de trial01/trial02/trial03 em testes (usar MOCKS, nunca live).
- Redeploy de staging sem confirmação de versão (validar `/api/health` após deploy).
- Alterar gates que já passaram (WhatsApp/PDF/copy/.txt/2º módulo/Assinatura).

## Próximo passo (quando o BO for resolvido)

1. Provar o caminho que gravou (Worker antigo vs. validação falha).
2. Corrigir: só gravar `recordAIUsage` após análise VÁLIDA exibida; saldo coerente
   tela ↔ reload ↔ servidor.
3. Teste automatizado reproduzindo "falha de IA + reload" (worker não grava em
   resposta vazia; frontend não commita em fallback).
4. `npm test` + `npm run build`; commit em develop (incluindo este handoff
   atualizado); deploy staging; reportar link + hash + versão do Worker.
