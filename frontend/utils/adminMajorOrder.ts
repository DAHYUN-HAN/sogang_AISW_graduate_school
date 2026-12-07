export function adjacentMajorOrder(ids: readonly number[], id: number, step: -1 | 1) {
  const from = ids.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return null;

  const order = [...ids];
  order[from] = ids[to];
  order[to] = id;
  return order;
}
