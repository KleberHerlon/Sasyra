import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  X,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { trackPurchase } from "../utils/analytics";
import { useSubscription } from "../hooks/useSubscription";
import {
  formatCardExpiry,
  formatCardNumber,
  formatCep,
  formatCpfCnpj,
  formatPhoneBR,
  isValidCpfCnpj,
  onlyDigits,
} from "../utils/documentValidation";

function readCachedUser() {
  try {
    const raw = localStorage.getItem("sasyra_auth_user");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const F = "'Inter','Segoe UI',system-ui,sans-serif";

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  background: "var(--surface)",
  color: "var(--text)",
  border: "1px solid var(--border)",
  borderRadius: 9,
  padding: "9px 12px",
  fontSize: 13,
  fontFamily: F,
  outline: "none",
};

const labelStyle = {
  display: "block",
  fontSize: 11,
  fontWeight: 600,
  color: "var(--textMuted)",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  marginBottom: 4,
  fontFamily: F,
};

export default function TransparentCheckoutModal({
  plan,
  billingCycle = "monthly",
  onClose,
  onSuccess,
}) {
  const { t, i18n } = useTranslation();
  const { refreshFromServer } = useSubscription();
  const isPt = String(i18n?.language || "pt-BR").toLowerCase().startsWith("pt");
  const cached = readCachedUser();

  const [name, setName] = useState(cached.nome || "");
  const [email, setEmail] = useState(cached.email || "");
  const [cpfCnpj, setCpfCnpj] = useState("");
  const [phone, setPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("PIX");

  // Cartão de Crédito (apenas em memória; nunca persistido)
  const [cardNumber, setCardNumber] = useState("");
  const [cardHolderName, setCardHolderName] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [addressNumber, setAddressNumber] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [pixData, setPixData] = useState(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const pollTimerRef = useRef(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const u = data?.session?.user;
      if (!u) return;
      if (!name && u.user_metadata?.nome) setName(u.user_metadata.nome);
      if (!email && u.email) setEmail(u.email);
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const cycle = billingCycle === "yearly" ? "yearly" : (billingCycle === "quarterly" ? "quarterly" : "monthly");
  const totalAmount = cycle === "yearly" ? plan.yearly : (cycle === "quarterly" ? plan.quarterly : plan.monthly);
  const formattedTotal = Number(totalAmount || 0).toLocaleString(isPt ? "pt-BR" : "en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const cycleLabel = cycle === "yearly"
    ? t("checkout.cycleYearly")
    : (cycle === "quarterly" ? t("checkout.cycleQuarterly") : t("checkout.cycleMonthly"));

  const finishWithConfirmation = async (transactionId) => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    trackPurchase({ value: totalAmount, transactionId });
    setConfirmed(true);
    await refreshFromServer().catch(() => {});
    setTimeout(() => {
      onSuccess?.();
    }, 1500);
  };

  useEffect(() => {
    if (!pixData?.paymentId || confirmed) return undefined;

    const checkStatus = async () => {
      try {
        const headers = {};
        const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
        const token = data?.session?.access_token;
        if (token) headers.Authorization = `Bearer ${token}`;

        const qs = new URLSearchParams({
          paymentId: pixData.paymentId,
          subscriptionId: pixData.subscriptionId || "",
          planKey: plan.key,
          billing: cycle,
        });
        const res = await fetch(`/api/billing/status?${qs.toString()}`, { headers });
        if (!res.ok) return;
        const statusData = await res.json().catch(() => ({}));
        if (statusData.confirmed) {
          await finishWithConfirmation(pixData.paymentId || pixData.subscriptionId);
        }
      } catch {
        // Ignora falha transitória de rede durante o polling
      }
    };

    pollTimerRef.current = setInterval(checkStatus, 4000);
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [pixData, confirmed, plan.key, cycle]); // eslint-disable-line react-hooks/exhaustive-deps

  const validateSubscriber = () => {
    if (!name.trim() || name.trim().length < 3) {
      setError(t("checkout.errInvalidName"));
      return false;
    }
    if (!email.trim() || !email.includes("@")) {
      setError(t("checkout.errInvalidEmail"));
      return false;
    }
    if (!isValidCpfCnpj(cpfCnpj)) {
      setError(t("checkout.errInvalidCpfCnpj"));
      return false;
    }
    const phoneDigits = onlyDigits(phone);
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      setError(t("checkout.errInvalidPhone"));
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!validateSubscriber()) return;

    let cardPayload = null;
    let holderPayload = null;

    if (paymentMethod === "CREDIT_CARD") {
      const numDigits = onlyDigits(cardNumber);
      const expDigits = onlyDigits(cardExpiry);
      const cvvDigits = onlyDigits(cardCvv);
      const cepDigits = onlyDigits(postalCode);
      const month = expDigits.slice(0, 2);
      const year = expDigits.slice(2, 4);

      if (
        !cardHolderName.trim() ||
        numDigits.length < 13 ||
        month.length !== 2 ||
        Number(month) < 1 ||
        Number(month) > 12 ||
        year.length !== 2 ||
        cvvDigits.length < 3
      ) {
        setError(t("checkout.errInvalidCard"));
        return;
      }
      if (cepDigits.length !== 8 || !addressNumber.trim()) {
        setError(t("checkout.errInvalidHolderAddress"));
        return;
      }

      cardPayload = {
        holderName: cardHolderName.trim(),
        number: numDigits,
        expiryMonth: month,
        expiryYear: `20${year}`,
        ccv: cvvDigits,
      };
      holderPayload = {
        name: name.trim(),
        email: email.trim(),
        cpfCnpj: onlyDigits(cpfCnpj),
        postalCode: cepDigits,
        addressNumber: addressNumber.trim(),
        phone: onlyDigits(phone),
      };
    }

    setLoading(true);
    try {
      const headers = { "Content-Type": "application/json" };
      const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
      const token = data?.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers,
        body: JSON.stringify({
          planKey: plan.key,
          billing: cycle,
          paymentMethod,
          customer: {
            name: name.trim(),
            email: email.trim(),
            cpfCnpj: onlyDigits(cpfCnpj),
            phone: onlyDigits(phone),
          },
          ...(cardPayload ? { creditCard: cardPayload, creditCardHolderInfo: holderPayload } : {}),
        }),
      });

      const checkout = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(checkout.error || t("checkout.errGeneric"));
        return;
      }

      if (checkout.checkoutUrl) {
        window.location.href = checkout.checkoutUrl;
        return;
      }

      if (checkout.mode === "sandbox_simulated") {
        setError(checkout.message || t("plans.checkoutPendingNotice"));
        return;
      }

      if (paymentMethod === "PIX") {
        setPixData({
          subscriptionId: checkout.subscriptionId,
          paymentId: checkout.paymentId,
          encodedImage: checkout.encodedImage,
          payload: checkout.payload,
          expirationDate: checkout.expirationDate,
        });
        return;
      }

      await finishWithConfirmation(checkout.paymentId || checkout.subscriptionId);
    } catch {
      setError(t("checkout.errGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPix = () => {
    if (!pixData?.payload) return;
    navigator.clipboard?.writeText(pixData.payload).then(() => {
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    }).catch(() => {});
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("checkout.modalTitle")}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        overflowY: "auto",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 520,
          background: "var(--card)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          padding: 24,
          boxShadow: "0 20px 50px rgba(15, 23, 42, 0.25)",
          fontFamily: F,
          color: "var(--text)",
          position: "relative",
          maxHeight: "94vh",
          overflowY: "auto",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--text)" }}>
              {t("checkout.modalTitle")}
            </h2>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "var(--emerald)", fontWeight: 600, marginTop: 4 }}>
              <ShieldCheck size={14} strokeWidth={1.9} />
              <span>{t("checkout.secureSsl")}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("checkout.closeBtn")}
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              color: "var(--textSub)",
              width: 32,
              height: 32,
              borderRadius: 8,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        {/* Resumo do Plano */}
        <div
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderLeft: "4px solid var(--primary)",
            borderRadius: 12,
            padding: "12px 14px",
            marginBottom: 16,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
              {t("checkout.planLabel")}
            </div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", marginTop: 2 }}>
              {plan.name}
            </div>
            <div style={{ fontSize: 12, color: "var(--textSub)" }}>{cycleLabel}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase" }}>
              {t("checkout.totalToPay")}
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "var(--primary)" }}>
              R$ {formattedTotal}
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--redBg)",
              border: "1px solid var(--red)",
              color: "var(--red)",
              fontSize: 12.5,
              marginBottom: 14,
            }}
          >
            <AlertCircle size={16} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error}</span>
          </div>
        )}

        {confirmed ? (
          <div
            style={{
              textAlign: "center",
              padding: "26px 16px",
              background: "var(--emeraldBg)",
              border: "1px solid var(--emerald)",
              borderRadius: 12,
            }}
          >
            <CheckCircle2 size={42} strokeWidth={1.75} style={{ color: "var(--emerald)", marginBottom: 10 }} />
            <h3 style={{ margin: "0 0 6px", fontSize: 18, fontWeight: 700, color: "var(--text)" }}>
              {t("checkout.paymentConfirmedTitle")}
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: "var(--textSub)" }}>
              {t("checkout.paymentConfirmedDesc", { plan: plan.name })}
            </p>
          </div>
        ) : pixData ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
            <p style={{ margin: 0, fontSize: 13, color: "var(--textSub)", textAlign: "center" }}>
              {t("checkout.scanQrPrompt")}
            </p>

            {pixData.encodedImage && (
              <div style={{ padding: 12, background: "#FFFFFF", borderRadius: 12, border: "1px solid var(--border)" }}>
                <img
                  src={`data:image/png;base64,${pixData.encodedImage}`}
                  alt="QR Code Pix SASYRA"
                  width={196}
                  height={196}
                  style={{ display: "block" }}
                />
              </div>
            )}

            <div style={{ width: "100%" }}>
              <label style={labelStyle} htmlFor="pix-payload-input">{t("checkout.pixCopyLabel")}</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id="pix-payload-input"
                  readOnly
                  value={pixData.payload || ""}
                  style={{ ...inputStyle, flex: 1, fontSize: 12 }}
                />
                <button
                  type="button"
                  onClick={handleCopyPix}
                  style={{
                    background: "var(--primary)",
                    color: "var(--primaryText)",
                    border: "none",
                    borderRadius: 9,
                    padding: "0 14px",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    whiteSpace: "nowrap",
                    fontFamily: F,
                  }}
                >
                  <Copy size={14} strokeWidth={1.75} />
                  {copiedPix ? t("checkout.copiedPixBtn") : t("checkout.copyPixBtn")}
                </button>
              </div>
            </div>

            <div
              style={{
                width: "100%",
                padding: "11px 14px",
                borderRadius: 10,
                background: "var(--greenBg)",
                border: "1px solid var(--border)",
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <Loader2 size={16} strokeWidth={2} className="animate-spin" style={{ color: "var(--primary)", flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--primary)" }}>
                  {t("checkout.awaitingPix")}
                </div>
                <div style={{ fontSize: 11, color: "var(--textSub)" }}>
                  {t("checkout.pixPollingHint")}
                  {pixData.expirationDate ? ` · ${t("checkout.pixExpiresAt", { date: new Date(pixData.expirationDate).toLocaleString("pt-BR") })}` : ""}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 13 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--textSub)" }}>
              {t("checkout.subscriberSection")}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={labelStyle} htmlFor="ck-name">{t("checkout.nameLabel")}</label>
                <input
                  id="ck-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("checkout.namePlaceholder")}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle} htmlFor="ck-email">{t("checkout.emailLabel")}</label>
                <input
                  id="ck-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("checkout.emailPlaceholder")}
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={labelStyle} htmlFor="ck-cpfcnpj">{t("checkout.cpfCnpjLabel")}</label>
                <input
                  id="ck-cpfcnpj"
                  required
                  value={cpfCnpj}
                  onChange={(e) => setCpfCnpj(formatCpfCnpj(e.target.value))}
                  placeholder={t("checkout.cpfCnpjPlaceholder")}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle} htmlFor="ck-phone">{t("checkout.phoneLabel")}</label>
                <input
                  id="ck-phone"
                  required
                  value={phone}
                  onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
                  placeholder={t("checkout.phonePlaceholder")}
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <div style={labelStyle}>{t("checkout.methodLabel")}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {[
                  { id: "PIX", Icon: QrCode, label: t("checkout.methodPix") },
                  { id: "CREDIT_CARD", Icon: CreditCard, label: t("checkout.methodCard") },
                ].map(({ id, Icon, label }) => {
                  const active = paymentMethod === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => { setPaymentMethod(id); setError(""); }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 7,
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: active ? "2px solid var(--primary)" : "1px solid var(--border)",
                        background: active ? "var(--greenBg)" : "var(--surface)",
                        color: active ? "var(--primary)" : "var(--textSub)",
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: "pointer",
                        fontFamily: F,
                      }}
                    >
                      <Icon size={15} strokeWidth={1.9} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {paymentMethod === "CREDIT_CARD" && (
              <div
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: 12,
                  padding: 14,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div>
                  <label style={labelStyle} htmlFor="ck-card-num">{t("checkout.cardNumberLabel")}</label>
                  <input
                    id="ck-card-num"
                    inputMode="numeric"
                    autoComplete="cc-number"
                    required
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                    placeholder="0000 0000 0000 0000"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle} htmlFor="ck-card-holder">{t("checkout.cardHolderLabel")}</label>
                  <input
                    id="ck-card-holder"
                    autoComplete="cc-name"
                    required
                    value={cardHolderName}
                    onChange={(e) => setCardHolderName(e.target.value.toUpperCase())}
                    placeholder={t("checkout.cardHolderPlaceholder")}
                    style={inputStyle}
                  />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 0.8fr", gap: 8 }}>
                  <div>
                    <label style={labelStyle} htmlFor="ck-card-exp">{t("checkout.cardExpiryLabel")}</label>
                    <input
                      id="ck-card-exp"
                      inputMode="numeric"
                      autoComplete="cc-exp"
                      required
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(formatCardExpiry(e.target.value))}
                      placeholder="MM/AA"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle} htmlFor="ck-card-cvv">{t("checkout.cardCvvLabel")}</label>
                    <input
                      id="ck-card-cvv"
                      inputMode="numeric"
                      autoComplete="cc-csc"
                      maxLength={4}
                      required
                      value={cardCvv}
                      onChange={(e) => setCardCvv(onlyDigits(e.target.value).slice(0, 4))}
                      placeholder="123"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle} htmlFor="ck-cep">{t("checkout.holderCepLabel")}</label>
                    <input
                      id="ck-cep"
                      inputMode="numeric"
                      autoComplete="postal-code"
                      required
                      value={postalCode}
                      onChange={(e) => setPostalCode(formatCep(e.target.value))}
                      placeholder="00000-000"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle} htmlFor="ck-addr-num">{t("checkout.holderNumberLabel")}</label>
                    <input
                      id="ck-addr-num"
                      required
                      value={addressNumber}
                      onChange={(e) => setAddressNumber(e.target.value)}
                      placeholder="100"
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                marginTop: 4,
                width: "100%",
                background: "var(--primary)",
                color: "var(--primaryText)",
                border: "none",
                borderRadius: 10,
                padding: "12px 16px",
                fontSize: 13.5,
                fontWeight: 700,
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.7 : 1,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                fontFamily: F,
              }}
            >
              {loading ? (
                <>
                  <Loader2 size={16} strokeWidth={2} className="animate-spin" />
                  {paymentMethod === "PIX" ? t("checkout.generatingPixBtn") : t("checkout.processingCardBtn")}
                </>
              ) : (
                <>
                  <Lock size={15} strokeWidth={2} />
                  {paymentMethod === "PIX" ? t("checkout.generatePixBtn") : t("checkout.payWithCardBtn")}
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
