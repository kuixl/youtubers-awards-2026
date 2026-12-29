// Each part is bound to its position. Reject incomplete or mixed editions.
export const chunks = 3;
export const nameOf = (i) => "stage-" + (i + 1) + ".bin";
export const context = (i) =>
  new TextEncoder().encode("MOGG/2026/show/1/" + i + "/" + chunks);
export async function unpack(ticket, read, progress) {
  if (ticket.byteLength !== 32) throw Error("ticket");
  const key = await crypto.subtle.importKey("raw", ticket, "AES-GCM", false, [
    "decrypt",
  ]);
  const plain = [];
  for (let i = 0; i < chunks; i++) {
    const data = new Uint8Array(await read(nameOf(i)));
    try {
      plain.push(
        await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: data.subarray(0, 12),
            additionalData: context(i),
          },
          key,
          data.subarray(12),
        ),
      );
    } catch {
      throw Error(i ? "damaged" : "ticket");
    }
    progress?.((i + 1) / chunks);
  }
  const stream = new Blob(plain)
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  const body = await new Response(stream).blob();
  const size = new DataView(await body.slice(0, 4).arrayBuffer()).getUint32(0);
  if (size > 65536) throw Error("manifest");
  const entries = JSON.parse(await body.slice(4, 4 + size).text());
  const files = new Map();
  let offset = 4 + size;
  for (const [name, type, length] of entries) {
    if (
      !/^[\w-]+\.\w+$/.test(name) ||
      files.has(name) ||
      !Number.isSafeInteger(length) ||
      length < 1
    )
      throw Error("entry");
    files.set(name, body.slice(offset, offset + length, type));
    offset += length;
  }
  if (offset !== body.size) throw Error("length");
  return files;
}
