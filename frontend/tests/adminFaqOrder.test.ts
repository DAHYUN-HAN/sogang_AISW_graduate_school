import assert from "node:assert/strict";
import test from "node:test";
import { moveFaqOrder } from "../utils/adminFaqOrder";

test("FAQ 드롭은 이동 방향과 관계없이 지정한 행의 위나 아래에 삽입한다", () => {
  const faqIds = [12, 5, 31, 8];

  assert.deepEqual(moveFaqOrder(faqIds, 12, 31, "after"), [5, 31, 12, 8]);
  assert.deepEqual(moveFaqOrder(faqIds, 8, 5, "before"), [12, 8, 5, 31]);
  assert.deepEqual(faqIds, [12, 5, 31, 8]);
});

test("같은 위치에 놓거나 목록에 없어진 행을 놓으면 순서를 변경하지 않는다", () => {
  const faqIds = [12, 5, 31];

  assert.equal(moveFaqOrder(faqIds, 5, 5, "after"), null);
  assert.equal(moveFaqOrder(faqIds, 5, 12, "after"), null);
  assert.equal(moveFaqOrder(faqIds, 5, 31, "before"), null);
  assert.equal(moveFaqOrder(faqIds, 5, 42, "after"), null);
  assert.equal(moveFaqOrder(faqIds, 42, 5, "before"), null);
});
