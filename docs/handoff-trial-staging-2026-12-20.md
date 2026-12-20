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

---

## Resolução do BO de IA — 2ª rodada (2026-12-20)

**Fato provado (grep no repo + schema):** o ÚNICO ponto que grava
`subscriptions.ai_analyses_used` + `INSERT ai_analyses` é `recordAIUsage`
(`server/authQuotaService.js`), chamado por `worker/index.js` e `server/proxy.js`.
Não há trigger de banco que incremente cota; `sasyra_migrate_from_localstorage` só
migra `patients`; `upsertSubscription` (frontend) não é chamado; o frontend só
grava cota em localStorage (`consumeAI`), nunca no Supabase.

**Frontend e Worker usam a MESMA validação** (`isValidAiText`, `src/core/ai/aiValidation.js`,
threshold 60 + regex de erro). Confirmado no bundle publicado
(chunk `WhatsAppShareModal-*.js`).

**Correções aplicadas (commit seguinte, `codeVersion: trial-credit-fix-v3`):**
1. Loop de providers: resposta vazia/inválida NÃO interrompe — tenta o próximo
   provedor (Gemini vazio/erro cai DeepSeek com o mesmo prompt/formato).
2. `recordAIUsage` reordenado: grava `ai_analyses` PRIMEIRO, desconta cota DEPOIS;
   tudo em try/catch — nunca há consumo sem registro e nunca estoura 500 após
   consumo parcial.
3. `codeVersion` no `/api/health` para provar a versão no edge.

**Diagnóstico direto no Supabase (SQL simples, sem `$$`):**
```sql
SELECT user_id, plan, ai_analyses_used, trial_evaluations_used, ai_period_start, updated_at
FROM subscriptions ORDER BY updated_at DESC NULLS LAST;

SELECT id, user_id, module_id, model, input_tokens, output_tokens,
       length(response_text) AS text_len, created_at
FROM ai_analyses ORDER BY created_at DESC LIMIT 20;
```
`length(response_text)` revela se a resposta gravada era vazia/curta (< 60) ou
válida, e `model` revela qual provedor gravou (gemini-3.8-flash / deepseek-chat).
Se o SQL do painel der "unterminated dollar-quoted string at $$", é porque colou
um trecho de função truncado — use apenas SELECTs simples acima.

**Testes novos:** Gemini 503 → DeepSeek 200 (consome 1 via deepseek-chat);
Gemini 200 vazio → DeepSeek 200 (não interrompe no vazio).

---

## Causa raiz provada (3ª rodada, 2026-12-20)

SELECT do Supabase provou: trial01 `ai_analyses_used=4`, `ai_analyses` 4 linhas
Ortopedia, `model=gemini-3.5-flash-lite`, `text_len` 2800–3366. Ou seja, a IA
GEROU texto válido e o SERVIDOR gravou (cota + ai_analyses), mas o FRONTEND
mostrou "Instabilidade" e NÃO exibiu.

**Por quê:** o modelo primário `gemini-3.8-flash` e o fallback `gemini-3.6-flash`
NÃO existem (404), e o Worker gastava 2×15s em timeout antes de cair no único
modelo válido `gemini-3.5-flash-lite`. Isso estourava o wall-time do Worker
(Cloudflare mata a execução), a resposta se perdia DEPOIS de `recordAIUsage`
ter gravado. Frontend via erro → contingência, com crédito já descontado.

**Fix (commit seguinte, `codeVersion: trial-credit-fix-v4`):**
1. Modelo primário/fallback = `gemini-3.5-flash-lite` (único comprovado) em
   `worker/index.js`, `server/proxy.js`, `src/lib/aiClient.js`, `src/core/ai/aiService.js`.
   Elimina os 2 timeouts de 15s — Worker responde em ~5s.
2. `callProxy` com timeout de 60s (`withTimeout`) no frontend.
3. Novo endpoint Worker `GET /api/ai/latest` (auth) devolve a última análise
   gravada (response_text + model + created_at).
4. Recuperação no frontend: se o proxy falhar/timeout, `runAIAnalysis` chama
   `/api/ai/latest` e, se houver análise válida recente (<2min), exibe-a como
   `recovered: true` — SEM re-gerar e SEM consumir novo crédito.
5. `recordAIUsage` reordenado (grava ai_analyses ANTES de descontar cota) + try/catch.

**Testes:** proxy 503 → recupera análise salva (sem re-gerar); Gemini 503 → retry
com backoff 1s no mesmo modelo; TimeoutError → 503 sem descontar cota.

---

## 4ª rodada (2026-12-20): carregar análise salva ao ABRIR

Problema: abrir paciente/módulo mostrava 'Pendente' em vez da análise já gravada
(ai_analyses) — a recuperação só acontecia pós-falha, não no carregamento.

Fix:
- \iService.analyzeClinicalSnapshot\ agora envia \_patientId\/\_moduleId\ ao
  proxy, então \ecordAIUsage\ grava patient_id/module_id nas próximas análises.
- \worker /api/ai/latest\ aceita \moduleId\ + \patientId\ e faz fallback para
  só \module_id\ quando o registro antigo tem patient_id NULL.
- \iClient.fetchLatestSavedAnalysis({moduleId, patientId})\ (exportada) consulta
  \/api/ai/latest\; \ecoverLatestAnalysis\ virou wrapper dela.
- Orthopedics.jsx e useClinicalAI.jsx têm useEffect que, ao abrir, busca a última
  análise e preenche \iRes\ se vazio (sem gerar, sem consumir).

Testes novos: \etchLatestSavedAnalysis\ devolve análise ao abrir (moduleId/patientId).

---

## 5ª rodada (2026-12-20): análise salva não aparecia ao abrir (janela de idade)

Causa exata: \etchLatestSavedAnalysis\ tinha \maxAgeMs = RECOVERY_WINDOW_MS\
(2min) por padrão, então ao abrir avaliação/relatório (horas depois) rejeitava a
análise já gravada (created_at antigo). Corrigido: \maxAgeMs = null\ (sem limite)
por padrão; \ecoverLatestAnalysis\ (pós-falha) passa \maxAgeMs: 2min\.

Teste: carregar análise salva antiga (3h) ao abrir continua retornando.

---

## 6ª rodada (2026-12-20): geração consumia mas mostrava erro (polling de recuperação)

Causa: após timeout/erro do proxy, o frontend fazia 1 só GET /api/ai/latest; se o
Worker ainda não tinha gravado, caía em fallback ('erro nenhum crédito') mesmo com
cota já consumida no servidor.

Fix:
- recoverLatestAnalysis agora faz POLLING de /api/ai/latest por até 90s (2s de
  intervalo) com estado 'verificando análise' (onRecovering plumbado até a UI).
- Poll só quando há incerteza (timeout/500/rede); 503 é 'sem resultado válido' e
  não faz polling.
- Recuperação retorna 'recovered' sem fallback -> commit de cota roda (saldo atualiza).
- Remoção de '#' literal: regex de título markdown aceita sem espaço (parseClinicalAiBlocks
  e cleanMarkdownAndLatex).
- codeVersion v7.

Testes: proxy 500 -> recupera e commit 1 (saldo atualiza); análise antiga carrega ao abrir.

---

## 7ª rodada (2026-12-20): polling em qualquer erro + títulos '#' (bold)

- Polling /api/ai/latest dispara em QUALQUER erro de geração (503/500/timeout/rede),
  exceto autenticação (401/403) e cota (429). Estado 'verificando' visível.
- Parser de títulos corrige '**# Título**' (negrito) — remove '#' literal.
- recoveryPollTimeoutMs/IntervalMs configuráveis (testes passam 0 para não esperar).
- codeVersion v8.

---

## 8ª rodada (2026-12-20): clock skew no polling, saldo UI em tempo real e quebra de linha em `stripRawUrls`

Causas raiz identificadas no reteste real (`trial02`, `3/5`):
1. **`stripRawUrls` (`src/core/ai/aiValidation.js`):** usava `.replace(/\s{2,}/g, " ")`, que colapsava `\n\n` em espaço simples, deixando títulos como `# Conduta e Próximos passos` inline no meio de uma linha e escapando do parser de títulos (`parseClinicalAiBlocks` / `cleanMarkdownAndLatex`). Além disso, `CrossFit.jsx`, `Neuro.jsx`, `Pediatria.jsx` e `GlobalDashboard.jsx` ainda renderizavam `{aiRes}` em `<pre>` bruto.
2. **Polling / timestamps (`src/lib/aiClient.js` + `worker/index.js` + `server/authQuotaService.js`):**
   - `fetchLatestSavedAnalysis` rejeitava qualquer análise com `ageMs < 0` (clock skew negativo entre relógio do cliente e Postgres `created_at`).
   - `recoverLatestAnalysis` não enviava `moduleId`/`patientId` e usava janela de 120s para proxy 60s + polling 90s.
   - `recordAIUsage` não verificava erro de FK (`23503`) no insert de `ai_analyses` para `patient_id` local não sincronizado.
3. **Saldo dessincronizado na UI (`3/5` -> `2/5` só após F5):**
   - `POST /api/anthropic` devolvia `authQuota.quota` pré-incremento e `GET /api/ai/latest` não devolvia `quota`.
   - Quando a resposta se perdia ou caía em recuperação/erro, a UI não sincronizava `sasyra_subscription` sem reload.

Correções aplicadas (`codeVersion: trial-credit-fix-v9`):
- `src/core/ai/aiValidation.js`: `stripRawUrls` preserva quebras de linha (`[ \t]{2,}` e `\n{3,}` -> `\n\n`).
- `src/core/reports/reportSanitizer.js`: `parseClinicalAiBlocks` e `cleanMarkdownAndLatex` removem chars invisíveis, blockquotes, múltiplos `#` e `#` após marcadores de lista/numeração; `<pre>` substituído por `<ClinicalAiFormattedText />` em `CrossFit.jsx`, `Neuro.jsx`, `Pediatria.jsx` e `GlobalDashboard.jsx`.
- `worker/index.js` & `server/authQuotaService.js`: `recordAIUsage` faz fallback para `patient_id: null` em erro de insert com `patient_id` local e retorna cota atualizada; `GET /api/ai/latest` retorna `serverNow`, `quota` e `Cache-Control: no-store`.
- `src/lib/aiClient.js`, `src/core/ai/aiService.js`, `src/hooks/useSubscription.js`, `src/screens/Orthopedics.jsx`, `src/components/ModuleEnhancer.jsx`: polling envia `moduleId`/`patientId`, tolera clock skew negativo até 60s usando `serverNow`, janela de 180s, estado `Verificando análise no servidor…` também no `ModuleEnhancer`, e sincronização imediata da cota na UI via `sasyra-sub-changed` / `sasyra-sub-refresh` sem double-commit.

Verificação e Deploy:
- `npm test`: 44 arquivos, 871 testes passando (inclui teste de integração real simulando atraso no provider + clock skew negativo + `# Conduta e Próximos passos`).
- `npm run build`: OK (`dist/assets/index-BWY8YOgY.js`).
- Staging deploy (`npx wrangler deploy --env staging`):
  - Preview: `https://sasyra-staging.relatos.workers.dev`
  - `codeVersion`: `trial-credit-fix-v9`
  - Worker Version ID: `7ac6e369-bac2-4e90-8b4b-1627f43e63e1`
  - Frontend bundle hash: `index-BWY8YOgY.js`

---

## 9ª rodada (2026-12-20): trava integral somente leitura (Trial encerrado) + alinhamento comercial/jurídico

### Estado
- **Bloqueio de escrita no Trial encerrado (saldo 0 ou > 7 dias):**
  - **Frontend:** `Orthopedics.jsx` (`saveAssessment`, `addLog`, `submitRetificar` + navegação silenciosa), `ProductionApp.jsx` (`saveExpressAssessment`), `Neuro.jsx` (`persistNeuro`, `saveAssessment`), `CardioRespiratory.jsx` (`persistCardio`) e `handleSaveAssessment` em `CrossFit.jsx`, `Pediatria.jsx`, `Nutrition.jsx`, `OccupationalTherapy.jsx` e `PhysicalEducation.jsx` agora consultam `isTrialReadOnly()` / `trialStatus?.isOver` **antes** de mutar estado React/localStorage e disparam `notifyTrialReadOnlyBlocked()` (modal "Escolher plano"), impedindo que avaliação ou evolução apareçam na tela ou no relatório após tentativa bloqueada.
  - **Servidor (Postgres/Supabase):** criada a migration idempotente `supabase/migrations/20261220_trial_readonly_server_guard.sql` (espelhada em `supabase/staging_schema.sql`) com `sasyra_enforce_trial_writable()` e triggers `BEFORE INSERT OR UPDATE` em todas as 13 tabelas clínicas (`patients`, `assessments`, `logs`, `appointments`, `transacoes`, `module_data`, `patient_access`, `patient_plans`, `pe_assessments`, `pe_treinos`, `pe_pse_sessions`, `patient_clinical_events`, `clinical_addenda`), rejeitando com `TRIAL_READ_ONLY` (`ERRCODE = 'P0001'`).
- **Copy comercial, planos e termos (`src/i18n/core.js`, `src/data/plans.js`, `src/screens/Plans.jsx`, `src/screens/LegalPage.jsx`, `src/ProductionApp.jsx`):**
  - Removida qualquer sugestão de 3 módulos no Trial no topo de `/plans`; visitante sem login não vê badge `Trial (X/5)` nem `Plano Atual`.
  - Mantidos preços (`Essencial R$ 69,90/mês · 30 IA`, `Combo 2 R$ 119,90/mês · 60 IA`, `All Access R$ 149,90/mês · 120 IA`), descontos (`10%` trimestral, `20%` anual), `81 testes`, `42 com vídeo`, `96 escalas`, sem IA ilimitada e exigindo confirmação de e-mail antes do acesso.
  - Termos, Privacidade, Consentimento e Rodapé distinguem portabilidade gratuita em tela, cópia em texto simples e `.txt`/JSON (inclusive no Trial encerrado / cancelamento) vs. PDF timbrado, impressão formatada e envio por WhatsApp exclusivos dos planos pagos.

### Provas
- `npm test`: **44 arquivos, 875 testes passando** (inclui `src/core/__tests__/trialWriteGuard.test.js` validando saldo 0 sem alteração de contagens em `patients`/`assessments`/`logs`/`appointments`, disparo de `sasyra-trial-readonly-blocked`, presença das travas nos módulos, migration SQL e copy comercial/jurídica).
- `npm run build`: **OK** (`dist/assets/index-DEhaSzPS.js`).
- Deploy staging (`npx wrangler deploy --env staging`):
  - Preview: `https://sasyra-staging.relatos.workers.dev`
  - `codeVersion`: `trial-credit-fix-v10`
  - Worker Version ID: `050b91e5-5b86-450c-9548-ce807e91dee3`
  - Frontend bundle hash: `index-DEhaSzPS.js`
- Nenhuma chamada de geração de IA foi executada em `trial01` (saldo 1) nem em `trial02` (saldo 0) durante as correções.

### Riscos e próximos testes
- **Risco pendente de banco:** aplicar `supabase/migrations/20261220_trial_readonly_server_guard.sql` no SQL Editor do Supabase **Staging** (e posteriormente Produção antes do release) para ativar os triggers `trg_trial_readonly_*` no Postgres.
- **Próximos testes (gate de staging):**
  1. Com `trial02` (saldo 0): tentar criar/editar paciente, salvar avaliação, registrar evolução, agendar na Agenda e lançar no Financeiro → todos devem abrir o modal de planos e manter contagens idênticas após F5; leitura, relatório em tela, copiar texto e `.txt` devem continuar liberados; PDF/impressão/WhatsApp bloqueados.
  2. Visitante anônimo em `/plans`: confirmar que não aparece `Trial 0/5` nem `Plano Atual`, e que o topo descreve corretamente até 2 módulos no Trial e 1/2/3 módulos nos planos pagos.
  3. Validar `trial01` (saldo 1 restante) apenas quando o gate de somente leitura acima estiver 100% aprovado.
