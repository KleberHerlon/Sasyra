import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const store = {};
vi.stubGlobal("sessionStorage", {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
});

import { trackSignUp, trackPurchase } from "../../utils/analytics.js";

const ROOT = process.cwd();

describe("Google Tag Manager GTM-P57RHXRT e eventos dataLayer", () => {
  beforeEach(() => {
    Object.keys(store).forEach((k) => delete store[k]);
    vi.stubGlobal("window", { dataLayer: [] });
  });

  it("index.html contém script no <head>, noscript logo após <body> e uma única ocorrência do contêiner", () => {
    const html = readFileSync(resolve(ROOT, "index.html"), "utf8");
    expect(html.match(/GTM-P57RHXRT/g)).toHaveLength(2);
    expect(html).toMatch(/<head>\s*<!-- Google Tag Manager -->/);
    expect(html).toMatch(/<body>\s*<!-- Google Tag Manager \(noscript\) -->/);
    expect(html).toContain("window.dataLayer = window.dataLayer || [];");
  });

  it("dispara sign_up_sasyra com method email", () => {
    trackSignUp("email");
    expect(window.dataLayer).toEqual([{ event: "sign_up_sasyra", method: "email" }]);
  });

  it("dispara purchase_sasyra com valor/ID e deduplica a mesma transação", () => {
    expect(trackPurchase({ value: 149.9, transactionId: "pay_123" })).toBe(true);
    expect(trackPurchase({ value: 149.9, transactionId: "pay_123" })).toBe(false);
    expect(window.dataLayer).toEqual([
      { event: "purchase_sasyra", currency: "BRL", value: 149.9, transaction_id: "pay_123" },
    ]);
  });
});
