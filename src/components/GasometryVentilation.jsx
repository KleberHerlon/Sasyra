import { useMemo } from "react";
import {
  calcPaO2FiO2,
  calcAaGradient,
  calcAnionGap,
  interpretAcidBase,
  calcPredictedBodyWeight,
  calcVtPerKg,
  calcDrivingPressure,
  calcComplacency,
  calcTobinIndex,
} from "../data/gasometriaScales";
import { CollapsibleSub } from "../components";

const F = "'Inter','Segoe UI',system-ui,sans-serif";
const inp = (C) => ({ width: "100%", boxSizing: "border-box", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13, padding: "8px 10px", outline: "none", fontFamily: F });
const lbl = (C) => ({ display: "block", fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: C.textMuted, marginBottom: 4 });

function NumField({ C, label, value, onChange, step, min, max, unit }) {
  return (
    <div>
      <span style={lbl(C)}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <input type="number" step={step || "any"} min={min} max={max} value={value || ""} onChange={e => onChange(e.target.value)} style={inp(C)} />
        {unit && <span style={{ fontSize: 11, color: C.textMuted, flexShrink: 0 }}>{unit}</span>}
      </div>
    </div>
  );
}

function ResultRow({ C, label, value, tone = "text" }) {
  if (value === null || value === undefined || value === "") return null;
  const color = tone === "red" ? C.red : tone === "amber" ? C.amber : tone === "green" ? C.green : C.text;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, padding: "5px 0", borderBottom: `1px dashed ${C.border}` }}>
      <span style={{ color: C.textMuted }}>{label}</span>
      <span style={{ color, fontWeight: 700, textAlign: "right" }}>{value}</span>
    </div>
  );
}

export default function GasometryVentilation({ C, value, onChange, alturaCm, sexo }) {
  const g = value?.gasometria || {};
  const vm = value?.ventilacao || {};

  const setG = (k, v) => onChange({ ...value, gasometria: { ...g, [k]: v } });
  const setVm = (k, v) => onChange({ ...value, ventilacao: { ...vm, [k]: v } });

  const pf = useMemo(() => calcPaO2FiO2(g.paO2, g.fio2), [g.paO2, g.fio2]);
  const aa = useMemo(() => calcAaGradient(g.paO2, g.paCO2, g.fio2), [g.paO2, g.paCO2, g.fio2]);
  const gap = useMemo(() => calcAnionGap(g.sodio, g.cloro, g.hco3), [g.sodio, g.cloro, g.hco3]);
  const acidBase = useMemo(() => interpretAcidBase({ pH: g.ph, paCO2: g.paCO2, hco3: g.hco3 }), [g.ph, g.paCO2, g.hco3]);

  const pbw = useMemo(() => calcPredictedBodyWeight(alturaCm, sexo), [alturaCm, sexo]);
  const vtPerKg = useMemo(() => calcVtPerKg(vm.volumeCorrente, pbw), [vm.volumeCorrente, pbw]);
  const driving = useMemo(() => calcDrivingPressure(vm.pplat, vm.peep), [vm.pplat, vm.peep]);
  const complacencia = useMemo(() => calcComplacency(vm.volumeCorrente, vm.pplat, vm.peep), [vm.volumeCorrente, vm.pplat, vm.peep]);
  const tobin = useMemo(() => calcTobinIndex(vm.frequencia, vm.volumeCorrente), [vm.frequencia, vm.volumeCorrente]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <CollapsibleSub title="Gasometria Arterial / Venosa" defaultOpen={false}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
          <div>
            <span style={lbl(C)}>Tipo de amostra</span>
            <select value={g.tipo || ""} onChange={e => setG("tipo", e.target.value)} style={{ ...inp(C), cursor: "pointer" }}>
              <option value="">Selecionar…</option>
              <option value="arterial">Arterial</option>
              <option value="venosa">Venosa</option>
            </select>
          </div>
          <NumField C={C} label="FiO₂ da coleta (%)" value={g.fio2} onChange={v => setG("fio2", v)} min={21} max={100} step="1" unit="%" />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
          <NumField C={C} label="pH" value={g.ph} onChange={v => setG("ph", v)} step="0.01" min={6.8} max={7.8} />
          <NumField C={C} label="PaO₂" value={g.paO2} onChange={v => setG("paO2", v)} step="1" unit="mmHg" />
          <NumField C={C} label="PaCO₂" value={g.paCO2} onChange={v => setG("paCO2", v)} step="1" unit="mmHg" />
          <NumField C={C} label="HCO₃⁻" value={g.hco3} onChange={v => setG("hco3", v)} step="0.1" unit="mEq/L" />
          <NumField C={C} label="BE" value={g.be} onChange={v => setG("be", v)} step="0.1" unit="mEq/L" />
          <NumField C={C} label="SaO₂" value={g.sao2} onChange={v => setG("sao2", v)} step="1" unit="%" />
          <NumField C={C} label="Lactato" value={g.lactato} onChange={v => setG("lactato", v)} step="0.1" unit="mmol/L" />
          <NumField C={C} label="Na⁺" value={g.sodio} onChange={v => setG("sodio", v)} step="1" unit="mEq/L" />
          <NumField C={C} label="Cl⁻" value={g.cloro} onChange={v => setG("cloro", v)} step="1" unit="mEq/L" />
        </div>
        <div style={{ background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 12px", marginBottom: 8 }}>
          <ResultRow C={C} label="PaO₂/FiO₂ (P/F)" value={pf ? `${pf.ratio} — ${pf.classification}` : null} tone={pf?.ratio <= 200 ? "red" : pf?.ratio <= 300 ? "amber" : "green"} />
          <ResultRow C={C} label="Gradiente A-a" value={aa ? `${aa.gradient} mmHg` : null} />
          <ResultRow C={C} label="Anion gap" value={gap ? `${gap.gap} — ${gap.interpretation}` : null} tone={gap?.gap > 12 ? "amber" : "text"} />
          <ResultRow C={C} label="Distúrbio ácido-base" value={acidBase ? `${acidBase.primary} — ${acidBase.compensation}` : null} tone={acidBase && /acidose/i.test(acidBase.primary) ? "amber" : "text"} />
          {acidBase && <div style={{ fontSize: 10, color: C.textDim, marginTop: 4, lineHeight: 1.5 }}>Suporte à decisão: correlacionar com o quadro clínico (agudo vs crônico) e repetir a gasometria conforme evolução. Não substitui julgamento médico.</div>}
        </div>
        <NumField C={C} label="Data/hora da coleta" value={g.dataHora} onChange={v => setG("dataHora", v)} />
      </CollapsibleSub>

      <CollapsibleSub title="Ventilação Mecânica / Suporte Ventilatório" defaultOpen={false}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
          <div>
            <span style={lbl(C)}>Suporte atual</span>
            <select value={vm.suporte || ""} onChange={e => setVm("suporte", e.target.value)} style={{ ...inp(C), cursor: "pointer" }}>
              <option value="">Selecionar…</option>
              <option value="arAmbiente">Ar ambiente</option>
              <option value="oxigenioterapia">Oxigenioterapia</option>
              <option value="vni">VNI</option>
              <option value="vmi">Ventilação mecânica invasiva</option>
            </select>
          </div>
          <div>
            <span style={lbl(C)}>Modo ventilatório</span>
            <select value={vm.modo || ""} onChange={e => setVm("modo", e.target.value)} style={{ ...inp(C), cursor: "pointer" }}>
              <option value="">Selecionar…</option>
              <option value="a_c">A/C (Assistido/Controlado)</option>
              <option value="pcv">PCV</option>
              <option value="vcv">VCV</option>
              <option value="psv">PSV</option>
              <option value="simv">SIMV</option>
              <option value="cpap">CPAP</option>
            </select>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
          <NumField C={C} label="FiO₂ (%)" value={vm.fio2} onChange={v => setVm("fio2", v)} min={21} max={100} step="1" unit="%" />
          <NumField C={C} label="PEEP" value={vm.peep} onChange={v => setVm("peep", v)} step="0.5" unit="cmH₂O" />
          <NumField C={C} label="Volume corrente (VT)" value={vm.volumeCorrente} onChange={v => setVm("volumeCorrente", v)} step="10" unit="mL" />
          <NumField C={C} label="Frequência (FR)" value={vm.frequencia} onChange={v => setVm("frequencia", v)} step="1" unit="rpm" />
          <NumField C={C} label="Pressão de pico" value={vm.ppico} onChange={v => setVm("ppico", v)} step="1" unit="cmH₂O" />
          <NumField C={C} label="Pressão de platô" value={vm.pplat} onChange={v => setVm("pplat", v)} step="1" unit="cmH₂O" />
        </div>
        <div style={{ background: C.cardAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 12px", marginBottom: 10 }}>
          {pbw && <ResultRow C={C} label="Peso predito (PBW)" value={`${pbw} kg`} />}
          <ResultRow C={C} label="VT por peso predito" value={vtPerKg ? `${vtPerKg.mlPerKg} mL/kg${vtPerKg.alert ? ` — ⚠ ${vtPerKg.alert}` : ""}` : null} tone={vtPerKg?.alert ? "red" : "text"} />
          <ResultRow C={C} label="Driving pressure" value={driving ? `${driving.driving} cmH₂O${driving.alert ? ` — ⚠ ${driving.alert}` : ""}` : null} tone={driving?.alert ? "red" : "text"} />
          <ResultRow C={C} label="Complacência estática" value={complacencia ? `${complacencia} mL/cmH₂O` : null} />
          <ResultRow C={C} label="Índice de Tobin (RSBI)" value={tobin ? `${tobin.rsbi} — ${tobin.interpretation}` : null} tone={tobin?.rsbi >= 105 ? "red" : "green"} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
          <div>
            <span style={lbl(C)}>Desmame (SBT)</span>
            <select value={vm.sbt || ""} onChange={e => setVm("sbt", e.target.value)} style={{ ...inp(C), cursor: "pointer" }}>
              <option value="">Selecionar…</option>
              <option value="aprovado">Aprovado</option>
              <option value="falhou">Falhou</option>
              <option value="emCurso">Em andamento</option>
            </select>
          </div>
          <div>
            <span style={lbl(C)}>Extubação</span>
            <select value={vm.extubacao || ""} onChange={e => setVm("extubacao", e.target.value)} style={{ ...inp(C), cursor: "pointer" }}>
              <option value="">Selecionar…</option>
              <option value="sim">Realizada</option>
              <option value="nao">Não realizada</option>
            </select>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
          <NumField C={C} label="PImáx" value={vm.pimax} onChange={v => setVm("pimax", v)} step="1" unit="cmH₂O" />
          <NumField C={C} label="PEmáx" value={vm.pemax} onChange={v => setVm("pemax", v)} step="1" unit="cmH₂O" />
          <NumField C={C} label="Pico de fluxo de tosse" value={vm.picoFluxoTosse} onChange={v => setVm("picoFluxoTosse", v)} step="5" unit="L/min" />
        </div>
        <div>
          <span style={lbl(C)}>Traqueostomia</span>
          <select value={vm.traqueostomia || ""} onChange={e => setVm("traqueostomia", e.target.value)} style={{ ...inp(C), cursor: "pointer", marginBottom: 10 }}>
            <option value="">Selecionar…</option>
            <option value="sim">Presente</option>
            <option value="nao">Ausente</option>
          </select>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <span style={lbl(C)}>RASS</span>
            <select value={vm.rass || ""} onChange={e => setVm("rass", e.target.value)} style={{ ...inp(C), cursor: "pointer" }}>
              <option value="">Selecionar…</option>
              {["+4","+3","+2","+1","0","-1","-2","-3","-4","-5"].map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          <div>
            <span style={lbl(C)}>CAM-ICU</span>
            <select value={vm.camIcu || ""} onChange={e => setVm("camIcu", e.target.value)} style={{ ...inp(C), cursor: "pointer" }}>
              <option value="">Selecionar…</option>
              <option value="positivo">Positivo (delirium)</option>
              <option value="negativo">Negativo</option>
            </select>
          </div>
          <NumField C={C} label="MRC-SS (fraqueza adquirida)" value={vm.mrcSs} onChange={v => setVm("mrcSs", v)} step="1" min={0} max={60} />
          <NumField C={C} label="IMS" value={vm.ims} onChange={v => setVm("ims", v)} step="1" />
        </div>
      </CollapsibleSub>
    </div>
  );
}
