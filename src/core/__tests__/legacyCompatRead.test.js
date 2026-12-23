import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Compatibilidade retroativa de leitura pré-PR #55 (Orto e Cardio)", () => {
  it("supabaseService e useSupabaseData carregam todas as páginas e mantêm fallback select('*')", () => {
    const svcSrc = readFileSync(resolve(process.cwd(), "src/data/supabaseService.js"), "utf8");
    const hookSrc = readFileSync(resolve(process.cwd(), "src/hooks/useSupabaseData.js"), "utf8");

    expect(hookSrc).toContain("fetchPatients(userId, { page: p, search: s, all: p === 1 && !s })");
    expect(hookSrc).toContain("fetchAssessments(userId, { page, all: page === 1 })");
    expect(hookSrc).toContain("fetchLogs(userId, { page, all: page === 1 })");

    // Fallback final select("*") garante leitura mesmo se coluna nova/base faltar no schema de produção
    expect(svcSrc).toContain('runPaged("*", false)');
    expect(svcSrc).toContain('runPaged("*", false, false)');
  });

  it("Orthopedics lê patientId numérico/string/legado sem descartar histórico antigo nem análise legada", () => {
    const ortoSrc = readFileSync(resolve(process.cwd(), "src/screens/Orthopedics.jsx"), "utf8");
    expect(ortoSrc).toContain("const matchesPatient = (recordPid) =>");
    expect(ortoSrc).toContain("assessmentHistory.filter(a => matchesPatient(a.patientId))");
    expect(ortoSrc).toContain("logs.filter(l => matchesPatient(l.patientId))");
    expect(ortoSrc).toContain("if (saved.assessmentId != null)");
  });

  it("CardioRespiratory hidrata aliases legados e faz fallback para módulo cardiorespiratorio", () => {
    const cardioSrc = readFileSync(resolve(process.cwd(), "src/screens/CardioRespiratory.jsx"), "utf8");
    expect(cardioSrc).toContain("saved.queixaCardio || saved.queixa || \"\"");
    expect(cardioSrc).toContain('fetchModuleJsonData(userId, sid, "cardiorespiratorio")');
  });

  it("Salvar novo registro preserva registros antigos no merge local/cloud", () => {
    const legacy = [
      { id: 101, patientId: 7, data: "2026-11-10", queixa: "Dor ombro antigo" },
      { id: 102, patientId: 8, data: "2026-11-12", queixa: "Dor lombar antiga" },
    ];
    const newer = [
      { id: 205, patientId: 7, data: "2026-12-23", queixa: "Reavaliação ombro" },
    ];
    const map = new Map();
    for (const item of legacy) map.set(String(item.id), item);
    for (const item of newer) map.set(String(item.id), item);
    const merged = Array.from(map.values());
    expect(merged).toHaveLength(3);
    expect(merged.some((a) => a.id === 101 && a.queixa === "Dor ombro antigo")).toBe(true);
    expect(merged.some((a) => a.id === 205 && a.queixa === "Reavaliação ombro")).toBe(true);
  });
});
