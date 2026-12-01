// FLUX email agent. Run with Node 18+:  node flux-email-agent.mjs
// Env vars: RESEND_API_KEY, OWNER_EMAIL (your inbox), FROM_EMAIL (verified sender, e.g. hello@yourdomain.com),
//           ANTHROPIC_API_KEY (optional: writes a personal welcome), ALLOWED_ORIGIN (your app's URL), PORT
import http from "node:http";

const { RESEND_API_KEY, OWNER_EMAIL, FROM_EMAIL, ANTHROPIC_API_KEY, ALLOWED_ORIGIN = "*", PORT = 8787 } = process.env;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function send(to, subject, html) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `FLUX <${FROM_EMAIL}>`, to, subject, html }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
}

async function welcomeText(name) {
  const fallback = `Welcome to My Week, ${name}! Put your plans down once and we'll keep your week clear and calm. Add a few plans today and your helper will start suggesting small, fun things to fit your routine.`;
  if (!ANTHROPIC_API_KEY) return fallback;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: "claude-sonnet-5-5", max_tokens: 300,
        messages: [{ role: "user", content: `Write a warm, short (under 70 words) welcome email body for ${name}, who just joined My Week by FLUX, a calm weekly planner for people who forget things. Plain text, no subject line, no placeholders.` }],
      }),
    });
    const d = await r.json();
    return d.content?.[0]?.text || fallback;
  } catch { return fallback; }
}

http.createServer(async (req, res) => {
  const cors = { "Access-Control-Allow-Origin": ALLOWED_ORIGIN, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST" };
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
  if (req.method !== "POST") return res.writeHead(405, cors).end();
  let body = "";
  for await (const c of req) { body += c; if (body.length > 5000) return res.writeHead(413, cors).end(); }
  try {
    const { name, email } = JSON.parse(body);
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.writeHead(400, cors).end("bad input");
    const text = await welcomeText(name);
    await send(email, "Welcome to My Week by FLUX", `<p>${esc(text).replace(/\n/g, "<br>")}</p><p>FLUX</p>`);
    await send(OWNER_EMAIL, `New FLUX signup: ${name}`, `<p><b>${esc(name)}</b> (${esc(email)}) just signed up to My Week.</p>`);
    res.writeHead(200, cors).end("ok");
  } catch (e) {
    console.error(e);
    res.writeHead(500, cors).end("error");
  }
}).listen(PORT, () => console.log(`FLUX agent listening on ${PORT}`));
