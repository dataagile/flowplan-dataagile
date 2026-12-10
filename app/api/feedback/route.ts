// DataAgile megaphone: feedback becomes a GLPI ticket (contract in the
// dataagile-frontend kit, references/megafone-feedback.md). The GLPI secrets
// stay on the server; without GLPI_URL/GLPI_APP_TOKEN/GLPI_USER_TOKEN the
// button is hidden (GET answers enabled:false). Uses the GLPI v1 REST API for
// ticket and files alike (one session, one set of credentials).
import { NextResponse } from "next/server";
import { HttpError, requireUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MB = 1048576;
const CATEGORIES = { erro: ["Reportar erro", 1], melhoria: ["Sugestão de melhoria", 2], feedback: ["Feedback geral", 2] } as const;
const glpi = () => {
  const { GLPI_URL: url, GLPI_APP_TOKEN: app, GLPI_USER_TOKEN: user } = process.env;
  return url && app && user ? { url: url.replace(/\/+$/, ""), app, user } : null;
};
export const GET = async () => NextResponse.json({ enabled: !!glpi() }, { headers: { "Cache-Control": "no-store" } });

const hits = new Map<string, number[]>();
const limited = (id: string) => {
  const now = Date.now();
  const recent = (hits.get(id) ?? []).filter((t) => now - t < 3600_000);
  recent.push(now);
  hits.set(id, recent);
  return recent.length > 10;
};
// Bytes, not the declared type.
const imageType = (b: Uint8Array) =>
  b[0] === 0x89 && b[1] === 0x50 ? "png" : b[0] === 0xff && b[1] === 0xd8 ? "jpeg" : b[0] === 0x47 && b[1] === 0x49 ? "gif" : b[0] === 0x52 && b[8] === 0x57 ? "webp" : "";
const isWebm = (b: Uint8Array) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
const scrub = (s: string) => s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[e-mail]").replace(/\b(Bearer|token|password|senha|secret)\b[=: ]+\S+/gi, "$1=[removido]");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const json = (v: string | null, max: number) => {
  if (!v || v.length > max) return null;
  try { return JSON.stringify(JSON.parse(v), null, 2); } catch { return null; }
};

async function call(g: NonNullable<ReturnType<typeof glpi>>, path: string, init: RequestInit, session?: string) {
  const headers = new Headers(init.headers);
  headers.set("App-Token", g.app);
  if (session) headers.set("Session-Token", session);
  else headers.set("Authorization", `user_token ${g.user}`);
  return fetch(`${g.url}/apirest.php${path}`, { ...init, headers, signal: AbortSignal.timeout(10_000) });
}

export async function POST(req: Request) {
  const g = glpi();
  if (!g) return NextResponse.json({ error: "Feedback não está configurado." }, { status: 404 });
  try {
    const user = await requireUser();
    if (limited(user.id)) return NextResponse.json({ error: "Muitos envios. Tente mais tarde." }, { status: 429 });
    const form = await req.formData();
    const category = String(form.get("category") ?? "") as keyof typeof CATEGORIES;
    const message = String(form.get("message") ?? "").trim();
    if (!CATEGORIES[category] || !message || message.length > 10_000) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    const [label, type] = CATEGORIES[category];
    const route = String(form.get("route") ?? "").slice(0, 300);
    const produto = process.env.FEEDBACK_PRODUCT || "DataAgile Docs";
    const content =
      `<p>${esc(scrub(message)).replace(/\n/g, "<br>")}</p><hr>` +
      `<p>Produto: ${esc(produto)}<br>Usuário: ${esc(user.name)} (${esc(user.email)})<br>Rota: ${esc(route)}<br>Data (UTC): ${new Date().toISOString()}</p>`;

    const init = await call(g, "/initSession", { method: "GET" });
    const session = init.ok ? ((await init.json()) as { session_token?: string }).session_token : undefined;
    if (!session) throw new Error("glpi session");
    const created = await call(g, "/Ticket", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: { name: `[${produto}] ${label}: ${scrub(message).slice(0, 80)}`, content, type } }) }, session);
    const id = created.ok ? ((await created.json()) as { id?: number }).id : undefined;
    if (!id) throw new Error("glpi ticket");

    const errors: string[] = [];
    const attach = async (name: string, bytes: Uint8Array, mime: string) => {
      const body = new FormData();
      body.set("uploadManifest", JSON.stringify({ input: { name, _filename: [name], itemtype: "Ticket", items_id: id } }));
      body.set("filename[0]", new Blob([bytes as BlobPart], { type: mime }), name);
      const r = await call(g, "/Document", { method: "POST", body }, session).catch(() => null);
      if (!r?.ok) errors.push(`Não foi possível anexar ${name}.`);
    };
    const files = form.getAll("attachments").filter((f): f is File => f instanceof File).slice(0, 10);
    let n = 0;
    for (const f of files) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const ext = f.size <= 10 * MB ? imageType(bytes) : "";
      if (ext) await attach(`imagem-${++n}.${ext}`, bytes, `image/${ext}`); else errors.push(`${f.name || "arquivo"}: tipo ou tamanho inválido.`);
    }
    const rec = form.get("recording");
    if (rec instanceof File && rec.size) {
      const bytes = new Uint8Array(await rec.arrayBuffer());
      if (rec.size <= 50 * MB && isWebm(bytes)) await attach("gravacao.webm", bytes, "video/webm"); else errors.push("Gravação inválida ou grande demais.");
    }
    const tech = json(form.get("tech_context") as string | null, 64_000);
    const elem = json(form.get("element_context") as string | null, 16_000);
    if (tech) await attach("dados-tecnicos.txt", new TextEncoder().encode(scrub(tech)), "text/plain");
    if (elem) await attach("elemento.txt", new TextEncoder().encode(scrub(elem)), "text/plain");
    void call(g, "/killSession", { method: "GET" }, session).catch(() => {});
    return NextResponse.json({ ticket_id: id, ticket_url: `${g.url}/front/ticket.form.php?id=${id}`, attachment_error: errors.join(" ") || null, tech_context_error: null }, { status: 201 });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("feedback", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Não foi possível abrir o chamado. Tente novamente." }, { status: 502 });
  }
}
