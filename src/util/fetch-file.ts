// Fetches files, and knows how much of everything asked for has arrived.

/** One file that was asked for. */
interface Download {
  arrived: number;
  /** Its size in bytes, or null as long as nobody knows. */
  size: number | null;
}
const downloads: Download[] = [];

const sum = (numbers: readonly number[]) => numbers.reduce((total, number) => total + number, 0);

/** How much of the files asked for so far has arrived, from 0 to 1. A file of unknown size counts as an average one. */
export function shareArrived() {
  const sizes = downloads.flatMap(({ size }) => size ?? []);
  if (!sizes.length) return 0;
  const expected = (sum(sizes) / sizes.length) * downloads.length;
  return expected ? sum(downloads.map(({ arrived }) => arrived)) / expected : 1;
}

/** Passes the bytes of a file on, and counts them. */
const counter = (download: Download) =>
  new TransformStream<Uint8Array, Uint8Array>({
    transform(bytes, onward) {
      // The size is that of the compressed file, but the bytes are unpacked already: there may be more.
      download.arrived = Math.min(download.arrived + bytes.length, download.size ?? Infinity);
      onward.enqueue(bytes);
    },
    flush() {
      download.size ??= download.arrived;
      download.arrived = download.size;
    },
  });

/** The answer for `url`. A development server answers a missing file with the start page, so HTML means it is missing. */
export async function fetchFile(url: string) {
  const download: Download = { arrived: 0, size: null };
  downloads.push(download);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const { headers } = response;
  if ((headers.get('content-type') ?? '').includes('text/html')) throw new Error(`${url} is missing`);
  download.size = Number(headers.get('content-length')) || null;
  return new Response(response.body?.pipeThrough(counter(download)), { headers });
}
