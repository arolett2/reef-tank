// Fetches one file, or fails with its name.

/** The answer for `url`. A development server answers a missing file with the start page, so HTML means it is missing. */
export async function fetchFile(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  if ((response.headers.get('content-type') ?? '').includes('text/html'))
    throw new Error(`${url} is missing`);
  return response;
}
