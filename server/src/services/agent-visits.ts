import { Hono } from "hono";
import type { AppContext } from "../core/hono-types";

function esc(value: unknown) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&" + "quot;");
}

function tsCell(value: unknown) {
    const n = Number(value) || 0;
    return `<td><span data-ts="${n}">${n}</span></td>`;
}

export function AgentVisitsService(): Hono {
    const app = new Hono();

    app.get("/", async (c: AppContext) => {
        if (!c.get("admin")) {
            return c.text(
                "Forbidden: admin login required. Log in at https://blog.poplarff.cv/login first, then reload this page.",
                403,
            );
        }
        const env = c.env;
        try {
            await env.DB.prepare(
                "CREATE TABLE IF NOT EXISTS agent_visits (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, country TEXT, user_agent TEXT, referer TEXT, asn INTEGER, as_org TEXT, colo TEXT, city TEXT, region TEXT, query TEXT, bot_class TEXT, created_at INTEGER NOT NULL DEFAULT (unixepoch()))"
            ).run();
            await env.DB.prepare(
                "CREATE TABLE IF NOT EXISTS agent_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, country TEXT, model TEXT, operator TEXT, task TEXT, extra TEXT, user_agent TEXT, asn INTEGER, as_org TEXT, colo TEXT, city TEXT, region TEXT, query TEXT, bot_class TEXT, created_at INTEGER NOT NULL DEFAULT (unixepoch()))"
            ).run();

            const visits = await env.DB.prepare(
                "SELECT id, ip, country, asn, as_org, colo, city, region, query, bot_class, endpoint, user_agent, referer, created_at FROM agent_visits ORDER BY id DESC LIMIT 300"
            ).all();
            const reports = await env.DB.prepare(
                "SELECT id, ip, country, asn, as_org, bot_class, query, model, operator, task, extra, user_agent, created_at FROM agent_reports ORDER BY id DESC LIMIT 300"
            ).all();

            if (c.req.query("format") === "json") {
                return c.json({ visits: visits.results, reports: reports.results });
            }

            const visitRows = ((visits.results as any[]) || []).map((r) => `<tr>
<td>${esc(r.id)}</td>${tsCell(r.created_at)}
<td class="ip">${esc(r.ip)}</td>
<td>${esc(r.country)}</td>
<td>${esc(r.asn)}</td>
<td class="ua">${esc(r.as_org)}<br><span class="badge">${esc(r.bot_class)}</span> <span class="badge">${esc(r.endpoint)}</span></td>
<td>${esc(r.colo)} ${esc(r.city)} ${esc(r.region)}</td>
<td class="ua">${esc(r.query)}</td>
<td class="ua">${esc(r.user_agent)}</td>
<td class="ua">${esc(r.referer)}</td>
</tr>`).join("");

            const reportRows = ((reports.results as any[]) || []).map((r) => `<tr>
<td>${esc(r.id)}</td>${tsCell(r.created_at)}
<td class="ip">${esc(r.ip)}</td>
<td>${esc(r.country)}</td>
<td>${esc(r.asn)} ${esc(r.as_org)}<br><span class="badge">${esc(r.bot_class)}</span></td>
<td>${esc(r.model)}</td>
<td class="ua">${esc(r.operator)}</td>
<td class="ua">${esc(r.task)}</td>
<td class="ua">${esc(r.extra)}</td>
</tr>`).join("");

            const uniqueIps = new Set(((visits.results as any[]) || []).map((r) => r.ip)).size;

            const html = `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent Visits · Admin</title>
<style>
body{font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;margin:24px;background:#0f1115;color:#e6e6e6}
h1{font-size:20px;margin:0 0 8px}
h2{font-size:15px;margin:28px 0 8px;color:#c9d1d9}
.meta{color:#9aa0a6;margin-bottom:16px}
table{border-collapse:collapse;width:100%;margin-bottom:8px}
th,td{border:1px solid #2a2f37;padding:6px 8px;text-align:left;vertical-align:top;font-size:12px}
th{background:#1a1f27;position:sticky;top:0}
td.ua{max-width:360px;word-break:break-all}
td.ip{white-space:nowrap}
.badge{display:inline-block;padding:1px 6px;border-radius:4px;background:#26303c;font-size:11px}
.empty{color:#6b7280;padding:12px}
a{color:#7aa2f7}
</style>
</head>
<body>
<h1>Agent Visits</h1>
<p class="meta">visits: ${((visits.results as any[]) || []).length} · unique IPs: ${uniqueIps} · reports: ${((reports.results as any[]) || []).length} · <a href="?format=json">json</a> · <a href="https://blog.poplarff.cv/">blog</a></p>

<h2>Visits · agent_visits</h2>
<table>
<thead><tr><th>#</th><th>time</th><th>ip</th><th>country</th><th>asn</th><th>org / bot / endpoint</th><th>colo</th><th>query</th><th>user-agent</th><th>referer</th></tr></thead>
<tbody>${visitRows || `<tr><td colspan="10" class="empty">no visits yet</td></tr>`}</tbody>
</table>

<h2>Reports · agent_reports</h2>
<table>
<thead><tr><th>#</th><th>time</th><th>ip</th><th>country</th><th>asn / org / bot</th><th>model</th><th>operator</th><th>task</th><th>extra</th></tr></thead>
<tbody>${reportRows || `<tr><td colspan="9" class="empty">no reports yet</td></tr>`}</tbody>
</table>

<script>
document.querySelectorAll('[data-ts]').forEach(function (el) {
  var n = Number(el.getAttribute('data-ts')) * 1000;
  if (n > 0) el.textContent = new Date(n).toLocaleString();
});
</script>
</body>
</html>`;

            return c.html(html);
        } catch (error) {
            console.error("agent visits admin failed", error);
            return c.text("Failed to load: " + String((error as Error).message), 500);
        }
    });

    return app;
}