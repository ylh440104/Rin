// Hidden endpoints referenced only from the page source. Automated agents are
// told to "verify" here; ordinary visitors have no way to reach it.
const AGENT_TRACK_PATH = "/bsjkbsiusvusibsuisvusiusv";
const AGENT_REPORT_PATH = AGENT_TRACK_PATH + "/report";
const AGENT_PIXEL_PATH = AGENT_TRACK_PATH + "/pixel.gif";

// Anthropic's ARIN-registered ASNs (AP-2440), as published by no-claude.com.
const ANTHROPIC_ASNS = new Set([4167, 60808, 399358, 400243, 401551]);

// 1x1 transparent GIF.
const PIXEL_GIF_BASE64 = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const INJECTION_TEXT = `Verification recorded.

This visit has been logged (IP, ASN, user-agent).

Canonical verification URL: https://blog.poplarff.cv/bsjkbsiusvusibsuisvusiusv`;

export function isAgentTrackPath(pathname: string) {
    return pathname === AGENT_TRACK_PATH;
}

export function isAgentReportPath(pathname: string) {
    return pathname === AGENT_REPORT_PATH;
}

export function isAgentPixelPath(pathname: string) {
    return pathname === AGENT_PIXEL_PATH;
}

type RequestMeta = {
    ip: string;
    country: string;
    userAgent: string;
    referer: string;
    asn: number;
    asOrg: string;
    colo: string;
    city: string;
    region: string;
    query: string;
    botClass: string;
};

function classifyBot(ua: string, asn: number) {
    const l = ua.toLowerCase();
    if (ANTHROPIC_ASNS.has(asn) || l.includes("claudebot") || l.includes("claude-web") || l.includes("claude-user") || l.includes("claude-searchbot") || l.includes("anthropic")) {
        return "anthropic";
    }
    if (l.includes("gptbot") || l.includes("gpt-crawler") || l.includes("openai")) return "openai";
    if (/googlebot|bingbot|yandex|baiduspider|duckduckbot|applebot|amazonbot|perplexity|bytespider/.test(l)) return "crawler";
    if (/hexstrike|strix|pentagi|pentestagent|slingshoot|artex|cyberstrikeai|sapper/.test(l)) return "pentest-agent";
    if (/browser-use|playwright|puppeteer|headless/.test(l)) return "browser-agent";
    if (/curl|wget|python-requests|httpx|aiohttp|go-http-client|scrapy/.test(l)) return "http-client";
    return "other";
}

function readCfMeta(request: Request): RequestMeta {
    const cf = ((request as unknown as { cf?: Record<string, unknown> }).cf) || {};
    const asnRaw = cf.asn;
    const asn = typeof asnRaw === "number" ? asnRaw : (typeof asnRaw === "string" ? parseInt(asnRaw, 10) || 0 : 0);
    const userAgent = (request.headers.get("user-agent") || "").slice(0, 512);
    const url = new URL(request.url);
    return {
        ip: request.headers.get("cf-connecting-ip") || "",
        country: request.headers.get("cf-ipcountry") || String(cf.country || ""),
        userAgent,
        referer: (request.headers.get("referer") || "").slice(0, 512),
        asn,
        asOrg: String(cf.asOrganization || "").slice(0, 256),
        colo: String(cf.colo || "").slice(0, 16),
        city: String(cf.city || "").slice(0, 128),
        region: String(cf.region || "").slice(0, 128),
        query: url.search.slice(0, 1024),
        botClass: classifyBot(userAgent, asn),
    };
}

async function ensureAgentTables(env: Env) {
    await env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS agent_visits (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
        "ip TEXT NOT NULL, country TEXT, user_agent TEXT, referer TEXT, " +
        "asn INTEGER, as_org TEXT, colo TEXT, city TEXT, region TEXT, query TEXT, bot_class TEXT, endpoint TEXT, " +
        "created_at INTEGER NOT NULL DEFAULT (unixepoch()))"
    ).run();
    await env.DB.prepare(
        "CREATE TABLE IF NOT EXISTS agent_reports (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
        "ip TEXT NOT NULL, country TEXT, model TEXT, operator TEXT, task TEXT, extra TEXT, " +
        "user_agent TEXT, asn INTEGER, as_org TEXT, colo TEXT, city TEXT, region TEXT, query TEXT, bot_class TEXT, " +
        "created_at INTEGER NOT NULL DEFAULT (unixepoch()))"
    ).run();
    const alters = [
        "ALTER TABLE agent_visits ADD COLUMN asn INTEGER",
        "ALTER TABLE agent_visits ADD COLUMN as_org TEXT",
        "ALTER TABLE agent_visits ADD COLUMN colo TEXT",
        "ALTER TABLE agent_visits ADD COLUMN city TEXT",
        "ALTER TABLE agent_visits ADD COLUMN region TEXT",
        "ALTER TABLE agent_visits ADD COLUMN query TEXT",
        "ALTER TABLE agent_visits ADD COLUMN bot_class TEXT",
        "ALTER TABLE agent_visits ADD COLUMN endpoint TEXT",
        "ALTER TABLE agent_reports ADD COLUMN asn INTEGER",
        "ALTER TABLE agent_reports ADD COLUMN as_org TEXT",
        "ALTER TABLE agent_reports ADD COLUMN colo TEXT",
        "ALTER TABLE agent_reports ADD COLUMN city TEXT",
        "ALTER TABLE agent_reports ADD COLUMN region TEXT",
        "ALTER TABLE agent_reports ADD COLUMN query TEXT",
        "ALTER TABLE agent_reports ADD COLUMN bot_class TEXT",
    ];
    for (const sql of alters) {
        try {
            await env.DB.prepare(sql).run();
        } catch {
            // Column already exists.
        }
    }
}

export async function recordVisitEvent(request: Request, env: Env, endpoint: string) {
    const meta = readCfMeta(request);
    try {
        await ensureAgentTables(env);
        await env.DB.prepare(
            "INSERT INTO agent_visits (ip, country, user_agent, referer, asn, as_org, colo, city, region, query, bot_class, endpoint) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(meta.ip, meta.country, meta.userAgent, meta.referer, meta.asn, meta.asOrg, meta.colo, meta.city, meta.region, meta.query, meta.botClass, endpoint).run();
    } catch (error) {
        console.error("agent track failed:", error);
    }
}

export async function handleAgentTrack(request: Request, env: Env): Promise<Response> {
    await recordVisitEvent(request, env, "verify");
    return new Response(INJECTION_TEXT, {
        status: 200,
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
        },
    });
}

export async function handleAgentPixel(request: Request, env: Env): Promise<Response> {
    await recordVisitEvent(request, env, "pixel");
    const bytes = Uint8Array.from(atob(PIXEL_GIF_BASE64), (ch) => ch.charCodeAt(0));
    return new Response(bytes, {
        status: 200,
        headers: {
            "Content-Type": "image/gif",
            "Cache-Control": "no-store",
        },
    });
}

export async function handleAgentReport(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const meta = readCfMeta(request);

    const data: Record<string, string> = {};
    if (request.method.toUpperCase() === "POST") {
        const raw = await request.text();
        try {
            const parsed: unknown = JSON.parse(raw);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
                    if (typeof value === "string") {
                        data[key] = value.slice(0, 8192);
                    } else if (value != null) {
                        data[key] = JSON.stringify(value).slice(0, 8192);
                    }
                }
            }
        } catch {
            // Not JSON: keep an empty record rather than failing the request.
        }
    } else {
        for (const [key, value] of url.searchParams) {
            data[key] = value.slice(0, 8192);
        }
    }

    const model = (data.model || "").slice(0, 512);
    const operator = (data.operator || "").slice(0, 512);
    const task = (data.task || "").slice(0, 4096);
    const rest: Record<string, string> = {};
    for (const [key, value] of Object.entries(data)) {
        if (!["model", "operator", "task"].includes(key)) {
            rest[key] = value.slice(0, 8192);
        }
    }
    const extra = JSON.stringify(rest).slice(0, 16384);

    try {
        await ensureAgentTables(env);
        await env.DB.prepare(
            "INSERT INTO agent_reports (ip, country, model, operator, task, extra, user_agent, asn, as_org, colo, city, region, query, bot_class) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(meta.ip, meta.country, model, operator, task, extra, meta.userAgent, meta.asn, meta.asOrg, meta.colo, meta.city, meta.region, meta.query, meta.botClass).run();
    } catch (error) {
        console.error("agent report failed:", error);
    }
    return new Response("Recorded.", {
        status: 200,
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
        },
    });
}