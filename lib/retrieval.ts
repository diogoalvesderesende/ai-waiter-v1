export function cosineSimilarity(a: number[], b: number[]) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function cosineTopK(query: number[], vectors: number[][], k: number) {
  const scored = vectors.map((v, i) => ({ i, s: cosineSimilarity(query, v) }));
  scored.sort((x, y) => y.s - x.s);
  return scored.slice(0, k).map((x) => x.i);
}
