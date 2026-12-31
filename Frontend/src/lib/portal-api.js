export function portalUrl(path) {
  const [route, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.set("route", route);
  return "/api/portal?" + params.toString();
}

export async function readPortalJson(response) {
  const type = response.headers.get("content-type") || "";
  if (!type.includes("application/json")) {
    throw new Error("The portal API is unavailable. Check the deployment and try again.");
  }
  return response.json();
}
