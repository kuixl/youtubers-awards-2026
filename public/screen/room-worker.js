// Scoped to /screen/. The requesting window owns its files. Don't persist them
// in the worker, share them with other tabs, or fall back to the network.
self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== self.location.origin ||
    !url.pathname.startsWith("/private/")
  )
    return;
  event.respondWith(asset(event, url.pathname.slice("/private/".length)));
});

async function asset(event, name) {
  const miss = () => new Response(null, { status: 404 });
  if (!event.clientId || !["GET", "HEAD"].includes(event.request.method))
    return miss();
  const client = await self.clients.get(event.clientId);
  if (!client?.url.startsWith(self.registration.scope)) return miss();
  const blob = await new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const finish = (data) => {
      clearTimeout(timer);
      port1.close();
      resolve(data);
    };
    const timer = setTimeout(() => finish(null), 10000);
    port1.onmessage = (m) => finish(m.data);
    client.postMessage({ type: "asset", name }, [port2]);
  });
  if (!(blob instanceof Blob)) return miss();
  const headers = new Headers({
    "Content-Type": blob.type,
    "Cache-Control": "no-store",
    "Accept-Ranges": "bytes",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
  });
  const range = event.request.headers.get("Range");
  let body = blob,
    status = 200;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
    const start = !match
      ? -1
      : match[1]
        ? +match[1]
        : Math.max(0, blob.size - Number(match[2]));
    const end =
      match?.[2] && match[1]
        ? Math.min(+match[2], blob.size - 1)
        : blob.size - 1;
    if (start < 0 || start > end) {
      headers.set("Content-Range", "bytes */" + blob.size);
      return new Response(null, { status: 416, headers });
    }
    status = 206;
    headers.set(
      "Content-Range",
      "bytes " + start + "-" + end + "/" + blob.size,
    );
    body = blob.slice(start, end + 1, blob.type);
  }
  headers.set("Content-Length", String(body.size));
  return new Response(event.request.method === "HEAD" ? null : body, {
    status,
    headers,
  });
}
