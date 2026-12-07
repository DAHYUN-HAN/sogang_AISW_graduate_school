import assert from "node:assert/strict";
import test from "node:test";
import { adjacentMajorOrder } from "../utils/adminMajorOrder";

test("전공을 한 칸 옮길 때 숨김 전공을 포함한 전체 관리 순서를 보낸다", () => {
  const ids = [8, 20, 6, 14];

  assert.deepEqual(adjacentMajorOrder(ids, 20, 1), [8, 6, 20, 14]);
  assert.deepEqual(adjacentMajorOrder(ids, 14, -1), [8, 20, 14, 6]);
  assert.deepEqual(ids, [8, 20, 6, 14]);
});

test("첫 항목 위, 마지막 항목 아래, 사라진 항목 이동은 저장하지 않는다", () => {
  const ids = [8, 20, 6];

  assert.equal(adjacentMajorOrder(ids, 8, -1), null);
  assert.equal(adjacentMajorOrder(ids, 6, 1), null);
  assert.equal(adjacentMajorOrder(ids, 99, 1), null);
});
