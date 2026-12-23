import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { StickySaveBar, UnsavedChangesModal } from "../../components/StickySaveBar.jsx";

describe("StickySaveBar e proteção de alterações não salvas nos 3 módulos ativos", () => {
  it("1) StickySaveBar renderiza estado salvo, alterações não salvas, Cancelar opcional e modo somente leitura", () => {
    const cleanHtml = renderToStaticMarkup(createElement(StickySaveBar, {
      onSave: () => {},
      hasUnsavedChanges: false,
      saveLabel: "Salvar avaliação",
    }));
    expect(cleanHtml).toContain("Sem alterações pendentes");
    expect(cleanHtml).toContain("Salvar avaliação");
    expect(cleanHtml).toContain("sticky");
    expect(cleanHtml).toContain("env(safe-area-inset-bottom");

    const dirtyHtml = renderToStaticMarkup(createElement(StickySaveBar, {
      onSave: () => {},
      onCancel: () => {},
      hasUnsavedChanges: true,
      saveLabel: "Salvar sessão",
    }));
    expect(dirtyHtml).toContain("Alterações não salvas");
    expect(dirtyHtml).toContain("Cancelar");
    expect(dirtyHtml).toContain("Salvar sessão");

    const readOnlyHtml = renderToStaticMarkup(createElement(StickySaveBar, {
      onSave: () => {},
      readOnly: true,
      hasUnsavedChanges: true,
    }));
    expect(readOnlyHtml).toContain("Modo somente leitura — salvamento bloqueado");
    expect(readOnlyHtml).toContain("Somente leitura");
    expect(readOnlyHtml).toContain("disabled");
  });

  it("2) UnsavedChangesModal oferece Continuar editando, Descartar e Salvar e sair (oculto em readOnly)", () => {
    const modalHtml = renderToStaticMarkup(createElement(UnsavedChangesModal, {
      open: true,
      readOnly: false,
      onSaveAndLeave: () => {},
      onDiscardAndLeave: () => {},
      onContinueEditing: () => {},
    }));
    expect(modalHtml).toContain("Alterações não salvas");
    expect(modalHtml).toContain("Continuar editando");
    expect(modalHtml).toContain("Descartar");
    expect(modalHtml).toContain("Salvar e sair");

    const roModalHtml = renderToStaticMarkup(createElement(UnsavedChangesModal, {
      open: true,
      readOnly: true,
      onSaveAndLeave: () => {},
      onDiscardAndLeave: () => {},
      onContinueEditing: () => {},
    }));
    expect(roModalHtml).not.toContain("Salvar e sair");
  });

  it("3) Ortopedia, Cardiorrespiratória e Neurofuncional integram StickySaveBar e UnsavedChangesModal chamando a mesma função do topo", () => {
    const assessmentSrc = readFileSync(resolve(process.cwd(), "src/Assessment.jsx"), "utf8");
    const ortoSrc = readFileSync(resolve(process.cwd(), "src/screens/Orthopedics.jsx"), "utf8");
    const cardioSrc = readFileSync(resolve(process.cwd(), "src/screens/CardioRespiratory.jsx"), "utf8");
    const neuroSrc = readFileSync(resolve(process.cwd(), "src/screens/Neuro.jsx"), "utf8");

    expect(assessmentSrc).toContain("<StickySaveBar");
    expect(assessmentSrc).toContain("onSave={handleSaveClick}");
    expect(ortoSrc).toContain("<StickySaveBar");
    expect(ortoSrc).toContain("<UnsavedChangesModal");
    expect(ortoSrc).toContain("guardNavigation");
    expect(cardioSrc).toContain("<StickySaveBar");
    expect(cardioSrc).toContain("<UnsavedChangesModal");
    expect(cardioSrc).toContain("guardNavigation");
    expect(neuroSrc).toContain("<StickySaveBar");
    expect(neuroSrc).toContain("<UnsavedChangesModal");
    expect(neuroSrc).toContain("guardNavigation");

    // Sem botões duplicados acima da StickySaveBar
    expect(cardioSrc).not.toContain(">Salvar Tudo<");
    expect(neuroSrc).not.toContain(">Salvar Tudo<");
    expect(ortoSrc).not.toContain(">+ Salvar sessão<");

    // ReportSection (Neuro/Cardio) possui Exportar .txt e SessionLogSection reporta dirty
    const enhancerSrc = readFileSync(resolve(process.cwd(), "src/components/ModuleEnhancer.jsx"), "utf8");
    expect(enhancerSrc).toContain("Exportar .txt");
    expect(enhancerSrc).toContain("onDirtyChange");

    // Express BodyMap possui atalho direto para Lombar e BodyMap traz lower-back para frente
    const expressSrc = readFileSync(resolve(process.cwd(), "src/components/ExpressAssessment.jsx"), "utf8");
    expect(expressSrc).toContain('"Lombar"');
    const componentsSrc = readFileSync(resolve(process.cwd(), "src/components.jsx"), "utf8");
    expect(componentsSrc).toContain('path[id="lower-back"]');
  });

  it("4) Checklist guiado filtra itens vazios como 'Condutas:' / 'Intervenções:'", async () => {
    const { extractStructuredPlanFromAiText, buildSessionChecklistFromPlan } = await import("../evolution/structuredPlan.js");
    const aiText = "# Sugestão de Conduta e Plano de Tratamento\n- Condutas:\n- Mobilidade de quadril 3x10\n- Intervenções: \n- Fortalecimento de glúteo médio 3x12";
    const plan = extractStructuredPlanFromAiText(aiText, { moduleId: "ortopedica", patientId: "p-quadril" });
    const names = plan.interventions.map((i) => i.name);
    expect(names).not.toContain("Condutas:");
    expect(names).not.toContain("Intervenções:");
    expect(names).toContain("Mobilidade de quadril 3x10");
    expect(names).toContain("Fortalecimento de glúteo médio 3x12");

    const legacyChecklist = buildSessionChecklistFromPlan({
      interventions: [
        { id: "1", name: "Condutas:" },
        { id: "2", name: "   " },
        { id: "3", name: "Ponte bipodal 3x12" },
      ],
    });
    expect(legacyChecklist).toHaveLength(1);
    expect(legacyChecklist[0].name).toBe("Ponte bipodal 3x12");
  });

  it("5) Lista/card/dashboard não duplicam nascimento, sexo, profissão ou convênio fora de Identificação do Paciente", () => {
    const prodAppSrc = readFileSync(resolve(process.cwd(), "src/ProductionApp.jsx"), "utf8");
    const cardioSrc = readFileSync(resolve(process.cwd(), "src/screens/CardioRespiratory.jsx"), "utf8");
    const neuroSrc = readFileSync(resolve(process.cwd(), "src/screens/Neuro.jsx"), "utf8");
    const dashSrc = readFileSync(resolve(process.cwd(), "src/screens/GlobalDashboard.jsx"), "utf8");

    expect(prodAppSrc).not.toContain("Nasc: {formatDateBR(p.dataNasc)}");
    expect(cardioSrc).not.toContain("Nasc: {formatDateBR(p.dataNasc)}");
    expect(neuroSrc).not.toContain("Nasc: {formatDateBR(p.dataNasc)}");
    expect(dashSrc).not.toContain("Nasc: {patient.dataNasc}");

    // Identificação completa recolhida e editável vive dentro do prontuário
    expect(cardioSrc).toContain("<PatientIdentification");
    expect(neuroSrc).toContain("<PatientIdentification");
  });

  it("6) AppMenu fixa o botão Sair no rodapé fora da área rolável e compacta alturas para Full HD e mobile", () => {
    const menuSrc = readFileSync(resolve(process.cwd(), "src/components/AppMenu.jsx"), "utf8");
    const footerIdx = menuSrc.indexOf('data-testid="app-menu-footer"');
    const logoutIdx = menuSrc.indexOf("onLogout && (");
    expect(footerIdx).toBeGreaterThan(-1);
    expect(logoutIdx).toBeGreaterThan(footerIdx);
    expect(menuSrc).toContain('maxHeight: "calc(100dvh - 72px)"');
  });
});
