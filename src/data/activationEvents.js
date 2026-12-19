// ─────────────────────────────────────────────────────────────────────────────
// Métricas de Ativação e Conversão (uso do produto, NUNCA dado clínico).
// Registra eventos de produto (trial, primeiro paciente, avaliação, relatório,
// assinatura) localmente (localStorage) e no Supabase (`activation_events`).
// Sem RLS afrouxado: usuário só insere os próprios eventos; admin lê agregado.
// ─────────────────────────────────────────────────────────────────────────────

import { supabase } from "../lib/supabase";

const LS_KEY = "sasyra_activation_events";

function isSupabaseConfigured() {
  const url = import.meta.env?.VITE_SUPABASE_URL;
  const key = import.meta.env?.VITE_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
    url !== "https://sua-url-supabase.supabase.co" &&
    key &&
    key !== "sua-anon-key-aqui"
  );
}

function hasStorage() {
  return typeof localStorage !== "undefined";
}

export function readLocalActivationEvents() {
  if (!hasStorage()) return [];
  try {
    const raw = localStorage.getItem(LS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function appendLocal(entry) {
  if (!hasStorage()) return;
  try {
    const list = readLocalActivationEvents();
    list.push(entry);
    localStorage.setItem(LS_KEY, JSON.stringify(list.slice(-500)));
  } catch {
    /* ignore */
  }
}

function readStoredUserId() {
  try {
    if (!hasStorage()) return null;
    const raw = localStorage.getItem("sasyra_auth_user");
    if (!raw) return null;
    const u = JSON.parse(raw);
    return u?.id || null;
  } catch {
    return null;
  }
}

/**
 * Se a tabela `activation_events` ainda não existir no Supabase (migração
 * pendente), desativa silenciosamente o envio em nuvem para evitar 404 repetidos.
 * O tracking local (localStorage) continua funcionando.
 */
let activationEventsCloudEnabled = true;

function disableActivationEventsCloud(err) {
  const msg = String(err?.message || err?.code || err?.status || "");
  if (/does not exist|relation|42P01|404|PGRST204/i.test(msg)) {
    activationEventsCloudEnabled = false;
  }
}

/**
 * Registra um evento de ativação/conversão. `meta` deve conter APENAS
 * informações de produto (plano, etapa, timestamps) — jamais dado clínico.
 */
export function trackActivationEvent(eventType, meta = {}) {
  if (!eventType) return;
  const entry = {
    event_type: eventType,
    meta: meta && typeof meta === "object" ? meta : {},
    created_at: new Date().toISOString(),
  };
  appendLocal(entry);

  const userId = readStoredUserId();
  if (activationEventsCloudEnabled && isSupabaseConfigured() && supabase && userId) {
    // Usa o UUID real da sessão do Supabase (não o id legado do localStorage,
    // que pode ser e-mail). Assim `auth.uid() = user_id` no RLS e evita 403.
    supabase.auth
      .getUser()
      .then(({ data }) => {
        const realUid = data?.user?.id;
        if (!realUid) return null;
        return supabase
          .from("activation_events")
          .insert({ user_id: realUid, event_type: eventType, meta: entry.meta });
      })
      .then(() => {})
      .catch((err) => {
        disableActivationEventsCloud(err);
      });
  }
  return entry;
}

/**
 * Último acesso do usuário atual (evento "last_access").
 */
export function trackLastAccess() {
  trackActivationEvent("last_access", { path: typeof window !== "undefined" ? window.location.pathname : "" });
}

/**
 * Lê o agregado de eventos do Supabase (somente admin tem RLS de leitura).
 * Retorna null se não configurado ou sem permissão.
 */
export async function fetchActivationEventsAdmin() {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("activation_events")
      .select("event_type, meta, created_at")
      .order("created_at", { ascending: true })
      .limit(5000);
    if (error) return null;
    return Array.isArray(data) ? data : [];
  } catch {
    return null;
  }
}

/**
 * Verifica se o usuário autenticado é administrador (perfil `is_admin`).
 */
export async function isCurrentUserAdmin() {
  if (!supabase) {
    // Sem Supabase configurado, permite acesso local ao próprio painel (dev).
    return true;
  }
  try {
    const { data } = await supabase.auth.getUser();
    const uid = data?.user?.id;
    if (!uid) return false;
    const { data: prof, error } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", uid)
      .maybeSingle();
    if (error) return false;
    return Boolean(prof?.is_admin);
  } catch {
    return false;
  }
}
