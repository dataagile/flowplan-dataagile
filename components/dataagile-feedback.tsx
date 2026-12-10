"use client";
// DataAgile megaphone (kit script public/dataagile/feedback.js) in a fixed
// slot at the top right; shown only when the server has GLPI configured.
import { useEffect } from "react";

declare global {
  interface Window {
    DAFeedback?: { init: (cfg: Record<string, unknown>) => unknown };
  }
}

export function DataAgileFeedback({ product, version, commit }: { product: string; version: string; commit: string }) {
  useEffect(() => {
    let off = false;
    void fetch("/api/feedback", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((c: { enabled?: boolean }) => {
        if (off || !c.enabled || document.getElementById("da-feedback-slot")) return;
        const slot = document.createElement("div");
        slot.id = "da-feedback-slot";
        slot.className = "da-megafone-slot";
        document.body.append(slot);
        for (const href of ["/dataagile/widgets.css", "/dataagile/feedback.css"]) {
          const l = document.createElement("link");
          l.rel = "stylesheet";
          l.href = href;
          document.head.append(l);
        }
        const s = document.createElement("script");
        s.src = "/dataagile/feedback.js";
        s.onload = () => window.DAFeedback?.init({ endpoint: "/api/feedback", enabled: true, produto: product, versao: version, commit });
        document.body.append(s);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [product, version, commit]);
  return null;
}
