"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui/button";

type Consent = "essential" | "analytics" | "all";
type Command = (...args: unknown[]) => void;
type TikTok = unknown[] & { track?: Command; page?: Command; _i?: Record<string, unknown>; _t?: Record<string, number> };
type TrackingWindow = Window & {
  dataLayer?: unknown[]; gtag?: Command;
  fbq?: Command & { callMethod?: Command; queue?: unknown[][]; loaded?: boolean; version?: string; push?: Command };
  _fbq?: Command; ttq?: TikTok; TiktokAnalyticsObject?: string;
};

const ga = process.env.NEXT_PUBLIC_GA4_ID;
const ads = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID;
const conversion = process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_LABEL;
const meta = process.env.NEXT_PUBLIC_META_PIXEL_ID;
const tiktok = process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID;
const posthog = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
const hackathon = process.env.NEXT_PUBLIC_HACKATHON_TRACKER_URL;
const trackingConfigured = Boolean(ga || ads || meta || tiktok || posthog || hackathon);
const tracking = () => window as TrackingWindow;

function cookieValue(name: string) {
  return document.cookie.split("; ").find((item) => item.startsWith(name + "="))?.slice(name.length + 1);
}
function setCookie(name: string, value: string, age: number) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${age}; SameSite=Lax; Path=/${location.protocol === "https:" ? "; Secure" : ""}`;
}
function script(src: string) {
  try {
    const parsed = new URL(src);
    if (parsed.protocol !== "https:" || Array.from(document.scripts).some((item) => item.src === parsed.href)) return;
    const element = document.createElement("script");
    element.async = true;
    element.src = parsed.href;
    document.head.append(element);
  } catch { /* Ignore malformed operator configuration. */ }
}

function init(consent: Consent) {
  if (consent === "essential") return;
  const win = tracking();
  const tag = ga || (consent === "all" ? ads : undefined);
  if (tag && !win.gtag) {
    win.dataLayer = win.dataLayer ?? [];
    win.gtag = function () {
      // eslint-disable-next-line prefer-rest-params -- Google Tag consumes the arguments object in its queue.
      win.dataLayer?.push(arguments);
    };
    const granted = consent === "all" ? "granted" : "denied";
    win.gtag("consent", "default", { analytics_storage: "granted", ad_storage: granted, ad_user_data: granted, ad_personalization: granted });
    win.gtag("js", new Date());
    if (ga) win.gtag("config", ga);
    if (ads && consent === "all") win.gtag("config", ads);
    script("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(tag));
  }
  if (hackathon) script(hackathon);
  if (consent !== "all") return;
  if (meta && !win.fbq) {
    const queue: unknown[][] = [];
    const fbq: NonNullable<TrackingWindow["fbq"]> = (...args) => fbq.callMethod ? fbq.callMethod(...args) : void queue.push(args);
    Object.assign(fbq, { push: fbq, loaded: true, version: "2.0", queue });
    win.fbq = win._fbq = fbq;
    fbq("init", meta);
    fbq("track", "PageView");
    script("https://connect.facebook.net/en_US/fbevents.js");
  }
  if (tiktok && !win.ttq) {
    const ttq: TikTok = [];
    ttq.track = (...args) => { ttq.push(["track", ...args]); };
    ttq.page = (...args) => { ttq.push(["page", ...args]); };
    const src = "https://analytics.tiktok.com/i18n/pixel/events.js";
    Object.assign(ttq, { _i: { [tiktok]: Object.assign([], { _u: src }) }, _t: { [tiktok]: Date.now() }, _o: { [tiktok]: {} } });
    win.TiktokAnalyticsObject = "ttq";
    win.ttq = ttq;
    script(src + "?sdkid=" + encodeURIComponent(tiktok) + "&lib=ttq");
    ttq.page();
  }
}

function analytics(event: string, data: Record<string, unknown> = {}) {
  if (!["all", "analytics"].includes(cookieValue("bk_consent") ?? "")) return;
  tracking().gtag?.("event", event, data);
  if (posthog && posthogHost) {
    try {
      const host = new URL(posthogHost);
      if (host.protocol !== "https:") return;
      const distinct_id = localStorage.getItem("bk_anonymous_id") ?? crypto.randomUUID();
      localStorage.setItem("bk_anonymous_id", distinct_id);
      void fetch(new URL("/i/v0/e/", host), {
        method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
        body: JSON.stringify({ api_key: posthog, event, properties: { distinct_id, ...data } }),
      }).catch(() => {});
    } catch { /* Tracking never blocks a product action. */ }
  }
}

export function TrackingConsent() {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<Consent | undefined>();
  useEffect(() => {
    if (!trackingConfigured) return;
    const consent = cookieValue("bk_consent") as Consent | undefined;
    const restore = window.setTimeout(() => {
      setSaved(consent);
      setOpen(consent === undefined);
    });
    if (consent) enableTracking(consent);
    return () => window.clearTimeout(restore);
  }, []);

  function select(value: Consent) {
    setCookie("bk_consent", value, 180 * 86400);
    if (value === "essential") setCookie("bk_utm", "", 0);
    setSaved(value);
    setOpen(false);
    if (saved && saved !== value) window.location.reload();
    else enableTracking(value);
  }

  if (!trackingConfigured) return null;
  return <>
    <button className="cookie-settings" type="button" onClick={() => setOpen(!open)} aria-expanded={open}>Cookie preferences</button>
    {open && <aside className="cookie-panel" aria-label="Cookie preferences">
      <strong>Choose optional tracking</strong><p>Essential cookies keep your account working. You can also allow analytics or advertising tracking.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="small" variant="outline" onClick={() => select("essential")}>Essential only</Button>
        <Button size="small" variant="outline" onClick={() => select("analytics")}>Allow analytics</Button>
        <Button size="small" onClick={() => select("all")}>Allow all</Button>
      </div>
    </aside>}
  </>;
}

function enableTracking(consent: Consent) {
  if (consent === "essential") return;
  init(consent);
  const params = new URL(window.location.href).searchParams;
  const campaign: Record<string, string> = {};
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]) {
    const value = params.get(key);
    if (value) campaign[key] = value.slice(0, 120);
  }
  if (Object.keys(campaign).length) setCookie("bk_utm", JSON.stringify(campaign), 30 * 86400);
  if (location.pathname === "/" && !sessionStorage.getItem("bk_landing_view")) {
    sessionStorage.setItem("bk_landing_view", "1");
    analytics("landing_page_view", campaign);
  }
  window.dispatchEvent(new Event("bundlekit-tracking-ready"));
}

export function VerifiedConversions({ purchases }: { purchases: { id: string; amount: number; currency: string; ads: boolean; analytics: boolean }[] }) {
  useEffect(() => {
    if (!trackingConfigured || !purchases.length) return;
    const send = () => {
      const consent = cookieValue("bk_consent");
      if (consent !== "analytics" && consent !== "all") return;
      init(consent);
      for (const order of purchases) {
        if (localStorage.getItem("bk_purchase_" + order.id) || !order.analytics) continue;
        const details = { transaction_id: order.id, value: order.amount / 100, currency: order.currency.toUpperCase() };
        analytics("purchase", details);
        if (order.ads && consent === "all") {
          const win = tracking();
          if (ads && conversion) win.gtag?.("event", "conversion", { ...details, send_to: ads + "/" + conversion });
          win.fbq?.("track", "Purchase", details, { eventID: order.id });
          win.ttq?.track?.("CompletePayment", details, { event_id: order.id });
        }
        localStorage.setItem("bk_purchase_" + order.id, "1");
      }
    };
    window.addEventListener("bundlekit-tracking-ready", send);
    send();
    return () => window.removeEventListener("bundlekit-tracking-ready", send);
  }, [purchases]);
  return null;
}
