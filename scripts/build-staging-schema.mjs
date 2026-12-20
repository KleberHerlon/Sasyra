// Gera um arquivo SQL único e ordenado para criar o schema completo do Supabase
// de STAGING (projeto separado do de produção).
//
// Uso:  node scripts/build-staging-schema.mjs
// Saída: supabase/staging_schema.sql  (cole no SQL Editor do Supabase staging)
//
// Ordem aplicada:
//   1. full_setup.sql  (schema base consolidado + RLS + billing + funções/travas)
//   2. migrations/*.sql (migrações incrementais idempotentes, em ordem cronológica)
//
// Todas as migrações são idempotentes (IF NOT EXISTS / DO $$ guards),
// então é seguro reexecutar.

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const supabaseDir = join(root, "supabase");
const migrationsDir = join(supabaseDir, "migrations");

const HEADER = [
  "-- ════════════════════════════════════════════════════════════════",
  "-- SASYRA — SCHEMA CONSOLIDADO DE STAGING (gerado automaticamente)",
  "-- ════════════════════════════════════════════════════════════════",
  "-- NÃO use este arquivo em PRODUÇÃO.",
  "-- Aplique somente no projeto Supabase de STAGING (separado).",
  "-- Todas as instruções são idempotentes.",
  "-- ════════════════════════════════════════════════════════════════",
  "",
].join("\n");

const base = readFileSync(join(supabaseDir, "full_setup.sql"), "utf8");

const migrations = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const parts = [HEADER, base];
for (const f of migrations) {
  parts.push(
    "\n\n-- ════════════════════════════════════════════════════════════════\n" +
      `-- MIGRATION: ${f}\n` +
      "-- ════════════════════════════════════════════════════════════════\n" +
      readFileSync(join(migrationsDir, f), "utf8")
  );
}

const output = parts.join("\n");
const outPath = join(supabaseDir, "staging_schema.sql");
writeFileSync(outPath, output, "utf8");

console.log("✅ Gerado:", outPath);
console.log(`   ${output.length.toLocaleString("pt-BR")} caracteres`);
console.log("\nArquivos incluídos (ordem de aplicação):");
console.log("   1. full_setup.sql");
migrations.forEach((f, i) => console.log(`   ${i + 2}. migrations/${f}`));
console.log("\nPróximo passo: cole o conteúdo de supabase/staging_schema.sql");
console.log("no SQL Editor do projeto Supabase de STAGING e execute.");
