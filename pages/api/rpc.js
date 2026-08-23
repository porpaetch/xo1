const RPC_URL = process.env.PANCAKE_SWAP_API_KEY;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!RPC_URL) {
    return res.status(500).json({ error: "PANCAKE_SWAP_API_KEY is not configured" });
  }

  try {
    const response = await fetch(RPC_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req.body),
    });
    const body = await response.text();
    res.status(response.status).send(body);
  } catch (error) {
    console.error("BSC RPC proxy failed:", error);
    res.status(502).json({ error: "Unable to reach BSC RPC" });
  }
}
