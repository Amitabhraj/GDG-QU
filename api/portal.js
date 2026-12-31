import certificateHandler from "./certificates/[...path].js";

// A single Vercel function handles nested portal routes through a query parameter.
export default async function portal(req, res) {
  const route = req.query?.route;
  if (typeof route !== "string" || route.length > 500 || !/^[a-zA-Z0-9_@.%-]+(?:\/[a-zA-Z0-9_@.%-]+)*$/.test(route) || route.split("/").some(p => p === "." || p === "..")) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ error: "Invalid portal route." }));
  }
  req.query = { ...req.query, path: route.split("/") };
  return certificateHandler(req, res);
}
