import { describe, it, expect, vi, afterEach } from "vitest";
import { createKeyedDebouncer } from "../../hooks/useSupabaseData";

describe("Fila/Debounce Indexado por patientId (useSupabaseData)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("não cancela o salvamento de um paciente quando outro paciente é editado em seguida", () => {
    vi.useFakeTimers();
    const saved = [];
    const debouncer = createKeyedDebouncer(500);

    debouncer.schedule("pac-A", () => saved.push("A-v1"));
    debouncer.schedule("pac-B", () => saved.push("B-v1"));

    vi.advanceTimersByTime(500);
    expect(saved).toEqual(["A-v1", "B-v1"]);
  });

  it("agrupa edições rápidas do mesmo patientId preservando o payload mais recente", () => {
    vi.useFakeTimers();
    const saved = [];
    const debouncer = createKeyedDebouncer(500);

    debouncer.schedule("pac-A", () => saved.push("A-old"));
    vi.advanceTimersByTime(250);
    debouncer.schedule("pac-A", () => saved.push("A-latest"));

    vi.advanceTimersByTime(499);
    expect(saved).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(saved).toEqual(["A-latest"]);
    expect(debouncer.pendingCount()).toBe(0);
  });
});
