// Outbound Console — AI draft proxy (Cloudflare Worker)
// Holds your Anthropic API key server-side so it never appears in the public page.
//
// Deploy:
//   1. Cloudflare dashboard > Workers & Pages > Create > Worker. Paste this in.
//   2. Settings > Variables > add a SECRET named ANTHROPIC_API_KEY (your key).
//   3. (Optional) set ALLOWED_ORIGIN to your Pages URL, e.g. https://chaichoong.github.io
//   4. Deploy, copy the worker URL, paste it into the console's Settings > AI proxy URL.

export default {
  async fetch(request, env) {
    const origin = env.ALLOWED_ORIGIN || "*";
    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "POST") return new Response("POST only", { status: 405, headers: cors });

    try {
      const body = await request.json();
      // Allow only the fields the app sends. Cap tokens. Lock the model server-side if you prefer.
      const payload = {
        model: body.model || "claude-sonnet-4-6",
        max_tokens: Math.min(body.max_tokens || 1000, 1000),
        system: body.system,
        messages: body.messages,
      };

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(payload),
      });

      const data = await res.text();
      return new Response(data, {
        status: res.status,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    } catch (e) {
      return new Response(JSON.stringify({ error: String(e) }), {
        status: 500,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
  },
};
