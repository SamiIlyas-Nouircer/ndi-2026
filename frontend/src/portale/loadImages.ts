// Loads images with byte progress: fetch + stream reader against Content-Length (or finished files
// when a size is missing), then an object URL decoded before use. A failed image is logged and
// comes back as null, so the intro still plays.
export async function loadImages(
  srcs: string[],
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<(string | null)[]> {
  const loaded = srcs.map(() => 0)
  const sizes = srcs.map(() => 0)
  let done = 0
  const report = () => {
    const total = sizes.every((s) => s > 0) ? sizes.reduce((a, b) => a + b, 0) : 0
    onProgress(total ? loaded.reduce((a, b) => a + b, 0) / total : done / srcs.length)
  }

  const one = async (src: string, i: number): Promise<string | null> => {
    try {
      const res = await fetch(src, { signal })
      if (!res.ok || !res.body) throw new Error(`${src}: HTTP ${res.status}`)
      sizes[i] = Number(res.headers.get('Content-Length')) || 0
      const reader = res.body.getReader()
      const chunks: Uint8Array[] = []
      for (;;) {
        const { done: end, value } = await reader.read()
        if (end) break
        chunks.push(value)
        loaded[i] += value.byteLength
        report()
      }
      const url = URL.createObjectURL(new Blob(chunks as BlobPart[], { type: res.headers.get('Content-Type') ?? '' }))
      const img = new Image()
      img.src = url
      await img.decode()
      return url
    } catch (e) {
      if (!signal?.aborted) console.error('Portale: image failed to load', e)
      return null
    } finally {
      done++
      report()
    }
  }
  return Promise.all(srcs.map((src, i) => one(src, i)))
}
