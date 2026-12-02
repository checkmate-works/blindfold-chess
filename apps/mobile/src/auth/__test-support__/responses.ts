export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** What a captive portal answers with: a 200 that is not JSON. */
export const captivePortalResponse = () =>
  new Response("<html><body>Sign in to the Wi-Fi</body></html>", {
    status: 200,
    headers: { "Content-Type": "text/html" },
  });
