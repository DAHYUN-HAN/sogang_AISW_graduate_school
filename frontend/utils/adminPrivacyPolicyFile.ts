const MAX_POLICY_CHARACTERS = 100_000;
export const MAX_POLICY_FILE_BYTES = MAX_POLICY_CHARACTERS * 4 + 3;
// Python str.strip() treats these additional boundary characters as whitespace.
const BOUNDARY_WHITESPACE = /^[\s\u001c-\u001f\u0085]+|[\s\u001c-\u001f\u0085]+$/g;

export function validatePrivacyPolicyFile(name: string, size?: number) {
  if (!/\.txt$/i.test(name)) throw new Error("TXT 파일을 선택해 주세요.");
  if (size !== undefined && size > MAX_POLICY_FILE_BYTES) {
    throw new Error("400 KB 이하의 TXT 파일을 선택해 주세요.");
  }
}

export function decodePrivacyPolicyFile(name: string, bytes: Uint8Array) {
  validatePrivacyPolicyFile(name, bytes.byteLength);
  let body: string;
  try {
    body = new TextDecoder("utf-8", { fatal: true })
      .decode(bytes)
      .replace(/\r\n?/g, "\n")
      .replace(BOUNDARY_WHITESPACE, "");
  } catch {
    throw new Error("UTF-8로 저장한 TXT 파일을 선택해 주세요.");
  }
  if (!body || body.includes("\0")) throw new Error("파일에 읽을 수 있는 처리방침 본문이 필요합니다.");
  if ([...body].length > MAX_POLICY_CHARACTERS) throw new Error("처리방침 본문은 100,000자 이하여야 합니다.");
  return body;
}
