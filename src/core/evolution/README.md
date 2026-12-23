# Padrão Reutilizável de Evolução Guiada, Reavaliação e Relatório (Módulos Futuros)

Novos módulos (Pediatria, Uroginecologia, Geriatria, Esportiva, etc.) devem reutilizar diretamente os blocos abaixo sem duplicar formulários ou lógica divergente:

1. **Plano Estruturado Interno**: `src/core/evolution/structuredPlan.js` (`extractStructuredPlanFromAiText`, `saveStructuredPlan`, `readStructuredPlan`, `buildSessionChecklistFromPlan`, `sanitizeChecklistForClinicalDocument`). Nunca inventar dado clínico ausente.
2. **Evolução Guiada Opcional (uso interno)**: `src/components/GuidedEvolutionPanel.jsx` — sempre recolhido/desligado por padrão; nunca exporta selo `IA` ou origem (`sugerido`, `adaptado`, `manual`) para documentos finais.
3. **Campos Progressivos + Reavaliação com Delta**: `src/components/EvolutionStructuredFields.jsx` + `src/core/evolution/reassessmentDelta.js` (`buildModuleReassessmentSummary`, `computeMetricDelta`), preservando valores originais.
4. **Fotos Antes/Depois com Consentimento**: `src/components/BeforeAfterPhotosSection.jsx` — bloco recolhido opcional, exige consentimento assinado antes da primeira foto e só entra no relatório quando ativado pelo profissional.
5. **Saída Documental Limpa**: `src/core/reports/reportSanitizer.js` (`buildSessionFieldRows`, `buildModuleReportHTML`, `stripInternalAiMarkersFromClinicalOutput`) e `src/utils/whatsappShare.js` — zero menção à IA, sugestão da IA, selo `IA`, roteiro ou origem dos itens no relatório, PDF, impressão, WhatsApp, TXT e evolução final.
