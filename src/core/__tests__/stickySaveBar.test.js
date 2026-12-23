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
  });
});
