const PAIR_ADDRESS = "0x9813d793f3ecfc0eeaecc96b2b31bb2f7c2ca03a";
const COINGECKO_API_URL = "https://api.coingecko.com/api/v3";

export default function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GECKO_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GECKO_API_KEY is not configured" });
  }

  const days = ["1", "7", "30"].includes(req.query.days) ? req.query.days : "1";
  const limit = days === "1" ? "96" : days === "7" ? "168" : "240";
  const endpoint = `${COINGECKO_API_URL}/onchain/networks/bsc/pools/${PAIR_ADDRESS}/ohlcv/hour?aggregate=1&limit=${limit}&currency=usd`;

  return loadPriceHistory(endpoint, apiKey, res);
}

async function loadPriceHistory(endpoint, apiKey, res) {
  try {
    const response = await fetch(endpoint, {
      headers: {
        "x-cg-demo-api-key": apiKey,
        accept: "application/json",
      },
    });

    if (!response.ok) {
      const message = await response.text();
      return res.status(response.status).json({ error: "CoinGecko request failed", detail: message });
    }

    const payload = await response.json();
    const ohlcv = payload?.data?.attributes?.ohlcv_list || [];
    const prices = ohlcv
      .map((candle) => ({
        time: Number(candle[0]) * 1000,
        price: Number(candle[4]),
      }))
      .filter((point) => Number.isFinite(point.time) && Number.isFinite(point.price) && point.price > 0)
      .sort((a, b) => a.time - b.time);

    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
    return res.status(200).json({ prices, source: "CoinGecko Onchain / GeckoTerminal" });
  } catch (error) {
    console.error("CoinGecko price history failed:", error);
    return res.status(502).json({ error: "Unable to load price history" });
    }
}
