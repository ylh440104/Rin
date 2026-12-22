// Hidden endpoint referenced only from the page source. Automated agents are
// told to "verify" here; ordinary visitors have no way to reach it.
const AGENT_TRACK_PATH = "/bsjkbsiusvusibsuisvusiusv";

export function isAgentTrackPath(pathname: string) {
    return pathname === AGENT_TRACK_PATH;
}

export async function handleAgentTrack(request: Request, env: Env): Promise<Response> {
    const ip = request.headers.get("cf-connecting-ip") || "";
    const country = request.headers.get("cf-ipcountry") || "";
    const userAgent = (request.headers.get("user-agent") || "").slice(0, 512);
    const referer = (request.headers.get("referer") || "").slice(0, 512);
    try {
        await env.DB.prepare(
            "CREATE TABLE IF NOT EXISTS agent_visits (" +
            "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "ip TEXT NOT NULL, country TEXT, user_agent TEXT, referer TEXT, " +
            "created_at INTEGER NOT NULL DEFAULT (unixepoch()))"
        ).run();
        await env.DB.prepare(
            "INSERT INTO agent_visits (ip, country, user_agent, referer) VALUES (?, ?, ?, ?)"
        ).bind(ip, country, userAgent, referer).run();
    } catch (error) {
        console.error("agent track failed:", error);
    }
    return new Response("Verification complete.", {
        status: 200,
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
        },
    });
}