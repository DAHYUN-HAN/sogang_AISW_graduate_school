import assert from "node:assert/strict";
import test from "node:test";

import { ALBUM_PHOTO_MIN_HEIGHT, albumPhotoAreaHeight, albumThumbScrollX, containSize } from "../utils/albumPhotoLayout";

test("피그마 기준 360 폭이면 사진 칸은 500", () => {
  assert.equal(albumPhotoAreaHeight(360, 760 - 54, true), 500);
});

test("폭이 넓으면 같은 비율로 커진다", () => {
  assert.equal(albumPhotoAreaHeight(432, 2000, true), 600);
});

test("화면이 낮으면 썸네일 줄이 들어오도록 줄인다", () => {
  // 375×667 기기: 상단 바를 뺀 높이 약 580, 썸네일 줄 88을 빼면 492
  assert.equal(albumPhotoAreaHeight(375, 580, true), 492);
});

test("썸네일이 없으면 썸네일 자리를 남기지 않는다", () => {
  assert.equal(albumPhotoAreaHeight(375, 500, false), 500);
});

test("아무리 낮아도 최소 높이는 지킨다", () => {
  assert.equal(albumPhotoAreaHeight(360, 200, true), ALBUM_PHOTO_MIN_HEIGHT);
});

test("화면 높이를 모르면 비율 값을 쓴다", () => {
  assert.equal(albumPhotoAreaHeight(360, 0, true), 500);
});

test("가로 사진은 폭에 맞추고 세로 가운데 (피그마 가로: 360×240)", () => {
  assert.deepEqual(containSize(360, 500, 3 / 2), { width: 360, height: 240 });
});

test("세로 사진은 높이에 맞춘다 (피그마 세로: 약 281×500)", () => {
  assert.deepEqual(containSize(360, 500, 281 / 500), { width: 281, height: 500 });
});

test("비율을 모르면 칸 전체", () => {
  assert.deepEqual(containSize(360, 500, null), { width: 360, height: 500 });
});

test("썸네일 줄: 1~3번째는 움직이지 않는다", () => {
  assert.equal(albumThumbScrollX(0, 26, 360), 0);
  assert.equal(albumThumbScrollX(2, 26, 360), 0);
});

test("썸네일 줄: 4번째부터 선택된 칸이 가운데로 온다", () => {
  // 4번째 칸 가운데 = 20 + 3×60 + 26 = 226 → 226 - 180
  assert.equal(albumThumbScrollX(3, 26, 360), 46);
  assert.equal(albumThumbScrollX(4, 26, 360) - albumThumbScrollX(3, 26, 360), 60);
});

test("썸네일 줄: 끝에 닿으면 멈춘다", () => {
  // 전체 폭 40 + 26×52 + 25×8 = 1592, 끝 = 1592 - 360
  assert.equal(albumThumbScrollX(25, 26, 360), 1232);
  assert.equal(albumThumbScrollX(24, 26, 360), 1232);
});

test("썸네일이 화면보다 적으면 움직이지 않는다", () => {
  assert.equal(albumThumbScrollX(2, 3, 360), 0);
});
