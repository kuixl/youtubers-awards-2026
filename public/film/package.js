// The ticket is handled only on the viewing device. Each part authenticates its position.
const parts = 5;
export const filename = index => 'v-' + (index + 1) + '.bin';
export const label = index => new TextEncoder().encode('MOGG-2026/V/' + index + '/' + parts);
export async function openFilm(ticket, read, progress = () => {}) {
  if (ticket.byteLength !== 32) throw new Error("ticket");
  const key = await crypto.subtle.importKey("raw", ticket, "AES-GCM", false, ["decrypt"]);
  const buffers = [];
  for (let index = 0; index < parts; index++) {
    const part = new Uint8Array(await read(filename(index)));
    try {
      buffers.push(await crypto.subtle.decrypt({
        name: "AES-GCM", iv: part.subarray(0,12), additionalData: label(index)
      }, key, part.subarray(12)));
    } catch {
      throw new Error(index ? "load" : "ticket");
    }
    progress((index+1)/parts);
  }
  return buffers;
}
export { parts };
