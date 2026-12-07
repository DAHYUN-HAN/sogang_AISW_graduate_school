import assert from "node:assert/strict";
import test from "node:test";
import { bannerDropSide, moveBannerOrder } from "../utils/adminBannerOrder";

test("dropping before or after moves only the source and keeps all banner IDs", () => {
  const ids = [7, 2, 33, 5];
  assert.deepEqual(moveBannerOrder(ids, 7, 33, "after"), [2, 33, 7, 5]);
  assert.deepEqual(moveBannerOrder(ids, 5, 2, "before"), [7, 5, 2, 33]);
  assert.deepEqual(moveBannerOrder(ids, 2, 33, "after"), [7, 33, 2, 5]);
  assert.deepEqual(ids, [7, 2, 33, 5]);
});

test("drops that do not move a banner or reference a missing ID do not save", () => {
  const ids = [7, 2, 33];
  assert.equal(moveBannerOrder(ids, 7, 2, "before"), null);
  assert.equal(moveBannerOrder(ids, 2, 7, "after"), null);
  assert.equal(moveBannerOrder(ids, 2, 2, "before"), null);
  assert.equal(moveBannerOrder(ids, 44, 2, "before"), null);
  assert.equal(moveBannerOrder(ids, 7, 44, "after"), null);
});

test("drop markers stay visible on a partially clipped row", () => {
  const row = { top: 50, bottom: 170 };
  const viewport = { top: 100, bottom: 150 };
  assert.deepEqual(bannerDropSide(117, row, viewport), { position: "before", inset: 50 });
  assert.deepEqual(bannerDropSide(133, row, viewport), { position: "after", inset: 20 });
  assert.deepEqual(bannerDropSide(70, row, { top: 0, bottom: 300 }), { position: "before", inset: 0 });
});
