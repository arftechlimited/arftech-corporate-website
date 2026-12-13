export async function onRequest() {
  return Response.json({ error: "preview_submission_disabled" }, {
    status: 503,
    headers: { "cache-control": "no-store" },
  });
}
