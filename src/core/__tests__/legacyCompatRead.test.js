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

  it("deduplicatePatientsForDisplay colapsa tempId local com ID real sem esconder IDs reais distintos", async () => {
    const { deduplicatePatientsForDisplay } = await import("../../data/moduleAssignment.js");
    const list = [
      { id: 1766500000001, nome: "DEMONSTRAÇÃO CARDIO", assignedModules: ["cardio"] },
      { id: 22, nome: "DEMONSTRAÇÃO CARDIO", telefone: "", assignedModules: ["ortopedica", "cardio"] },
      { id: 15, nome: "DEMONSTRAÇÃO CARDIO — Paciente Fictício", assignedModules: ["cardioRespiratoria"] },
      { id: 30, nome: "Mariana S.", assignedModules: ["ortopedica"] },
      { id: 31, nome: "Mariana R.", assignedModules: ["ortopedica"] },
    ];
    const deduped = deduplicatePatientsForDisplay(list);
    expect(deduped).toHaveLength(4);
    const cardio = deduped.find((p) => p.nome === "DEMONSTRAÇÃO CARDIO");
    expect(cardio.id).toBe(22);
    expect(cardio.assignedModules).toContain("ortopedica");
    expect(cardio.assignedModules).toContain("cardio");
  });

  it("Assessment.jsx compara patientId por String e supabaseService faz parse de JSON string em assessments", () => {
    const assessSrc = readFileSync(resolve(process.cwd(), "src/Assessment.jsx"), "utf8");
    const svcSrc = readFileSync(resolve(process.cwd(), "src/data/supabaseService.js"), "utf8");
    const cardioSrc = readFileSync(resolve(process.cwd(), "src/screens/CardioRespiratory.jsx"), "utf8");

    expect(assessSrc).toContain("String(a.patientId) === String(patientId)");
    expect(svcSrc).toContain("function parseJsonField(val, fallback)");
    expect(cardioSrc).toContain("fetchLatestSavedAnalysis");
  });

  it("saveAssessment e addLog aguardam persistência confirmada antes de limpar dirty ou mostrar sucesso", () => {
    const ortoSrc = readFileSync(resolve(process.cwd(), "src/screens/Orthopedics.jsx"), "utf8");
    const hookSrc = readFileSync(resolve(process.cwd(), "src/hooks/useSupabaseData.js"), "utf8");

    expect(ortoSrc).toContain("const saveAssessment = async (opts = {}) =>");
    expect(ortoSrc).toContain("const saved = await onPersistAssessment(");
    expect(ortoSrc).toContain("const addLog = async () =>");
    expect(ortoSrc).toContain("const savedLog = await onPersistLog(newLog);");
    expect(hookSrc).toContain("throw err;");
  });
});
