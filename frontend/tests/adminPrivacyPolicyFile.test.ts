import assert from "node:assert/strict";
import test from "node:test";

import { decodePrivacyPolicyFile } from "../utils/adminPrivacyPolicyFile";

const encode = (text: string) => new TextEncoder().encode(text);

test("방침 미리보기와 적용에 같은 UTF-8 본문을 사용한다", () => {
  const bytes = encode("\uFEFF  제1조 (목적)\r\n개인정보를 처리합니다.\r\n");
  assert.equal(decodePrivacyPolicyFile("처리방침.TXT", bytes), "제1조 (목적)\n개인정보를 처리합니다.");
});

test("서버가 제거하는 경계 공백도 미리보기에서 제거한다", () => {
  const bytes = encode("\u0085 \u001C제1조\u001F\t\u0085");
  assert.equal(decodePrivacyPolicyFile("처리방침.txt", bytes), "제1조");
});

test("지원하지 않는 파일, 깨진 인코딩, 빈 본문, 지나치게 긴 본문을 거부한다", () => {
  for (const [name, bytes, message] of [
    ["처리방침.pdf", encode("정책"), /TXT/],
    ["처리방침.txt", new Uint8Array([0xff]), /UTF-8/],
    ["처리방침.txt", encode(" \r\n "), /본문/],
    ["처리방침.txt", encode("정\0책"), /본문/],
    ["처리방침.txt", encode("가".repeat(100_001)), /100,000자/],
    ["처리방침.txt", new Uint8Array(400_004), /400 KB/],
  ] as const) {
    assert.throws(() => decodePrivacyPolicyFile(name, bytes), message);
  }
});
