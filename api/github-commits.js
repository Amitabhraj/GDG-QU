const REPOSITORY = "mayo-byte07/GDG-QU";
const PAGE_SIZE = 30;

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  const send = (status, body) => {
    res.statusCode = status;
    res.end(JSON.stringify(body));
  };
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(405, { error: "Method not allowed." });
  }
  const page = new URL(req.url, "http://localhost").searchParams.get("page") || "1";
  if (!/^[1-9]\d{0,3}$/.test(page)) return send(400, { error: "Invalid page." });

  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "GDG-QU-Website",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  try {
    const response = await fetch(
      `https://api.github.com/repos/${REPOSITORY}/commits?per_page=${PAGE_SIZE}&page=${page}`,
      { headers, signal: AbortSignal.timeout(10000) }
    );
    if (!response.ok) {
      const limited = response.status === 429 ||
        (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
      return send(limited ? 429 : 502, {
        error: limited ? "GitHub's request limit was reached. Please try again later." : "GitHub history is temporarily unavailable.",
      });
    }
    const commits = await response.json();
    if (!Array.isArray(commits)) throw new Error("Unexpected GitHub response");
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return send(200, { commits, hasMore: (response.headers.get("link") || "").includes('rel="next"') });
  } catch {
    return send(502, { error: "GitHub history is temporarily unavailable. Please try again." });
  }
}
