/** Reads bytes [start, end) of a file. */
export type ReadRange = (start: number, end: number, signal?: AbortSignal) => Promise<Uint8Array<ArrayBuffer>>;

export interface ZipEntry {
  name: string;
  /** Bytes [start, end) holding the local header and the data of this entry. */
  start: number;
  end: number;
  method: number;
  compressedSize: number;
}

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX_END_SIZE = 22 + 65535; // the record plus the longest comment

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const unreadable = () => new Error('Não foi possível ler as imagens. Baixe o .zip para vê-las.');

/** Lists the entries by reading only the index at the end of the file, not the images. */
export async function listZip(read: ReadRange, size: number, signal?: AbortSignal): Promise<ZipEntry[]> {
  const tailStart = Math.max(0, size - MAX_END_SIZE);
  const tail = await read(tailStart, size, signal);
  const view = viewOf(tail);
  let at = tail.length - 22;
  while (at >= 0 && view.getUint32(at, true) !== END) at--;
  if (at < 0) throw unreadable();

  const count = view.getUint16(at + 10, true);
  const indexSize = view.getUint32(at + 12, true);
  const indexStart = view.getUint32(at + 16, true);
  if (indexStart === 0xffffffff || count === 0xffff) throw unreadable(); // zip64: only above 4 GB

  const index =
    indexStart >= tailStart
      ? tail.subarray(indexStart - tailStart, indexStart - tailStart + indexSize)
      : await read(indexStart, indexStart + indexSize, signal);
  const entries = viewOf(index);
  const decoder = new TextDecoder();
  const found: ZipEntry[] = [];
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > index.length || entries.getUint32(p, true) !== CENTRAL) throw unreadable();
    const nameLength = entries.getUint16(p + 28, true);
    found.push({
      name: decoder.decode(index.subarray(p + 46, p + 46 + nameLength)),
      start: entries.getUint32(p + 42, true),
      end: 0,
      method: entries.getUint16(p + 10, true),
      compressedSize: entries.getUint32(p + 20, true),
    });
    p += 46 + nameLength + entries.getUint16(p + 30, true) + entries.getUint16(p + 32, true);
  }

  const inOrder = [...found].sort((a, b) => a.start - b.start);
  inOrder.forEach((e, i) => (e.end = inOrder[i + 1]?.start ?? indexStart));
  return found;
}

export async function readEntry(read: ReadRange, entry: ZipEntry, type: string, signal?: AbortSignal): Promise<Blob> {
  const bytes = await read(entry.start, entry.end, signal);
  const view = viewOf(bytes);
  if (bytes.length < 30 || view.getUint32(0, true) !== LOCAL) throw unreadable();
  const from = 30 + view.getUint16(26, true) + view.getUint16(28, true);
  const data = bytes.subarray(from, from + entry.compressedSize);
  if (data.length !== entry.compressedSize) throw unreadable();
  if (entry.method === 0) return new Blob([data], { type });
  if (entry.method !== 8) throw unreadable();
  const inflated = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Blob([await new Response(inflated).arrayBuffer()], { type });
}
