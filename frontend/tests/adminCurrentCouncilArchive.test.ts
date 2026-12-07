import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import { isValidElement } from "react";
import ts from "typescript";
import type { AdminCurrentCouncilArchiveProps } from "../components/admin/AdminCurrentCouncilArchive";

type ElementProps = {
  children?: unknown;
  label?: string;
  disabled?: boolean;
  onPress?: () => void;
  onChangeText?: (value: string) => void;
  value?: string;
};

const file = resolve("components/admin/AdminCurrentCouncilArchive.tsx");
const source = ts.transpileModule(readFileSync(file, "utf8"), {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
}).outputText;
const nativeRequire = createRequire(file);

function renderHarness() {
  const values: unknown[] = [];
  const refs: { current: unknown }[] = [];
  let stateIndex = 0;
  let refIndex = 0;
  const module = { exports: {} as { default: (props: AdminCurrentCouncilArchiveProps) => unknown } };
  const requireComponent = (id: string): unknown => {
    if (id === "react") return {
      useState(initial: unknown) {
        const index = stateIndex++;
        if (!(index in values)) values[index] = initial;
        return [values[index], (next: unknown) => {
          values[index] = typeof next === "function" ? next(values[index]) : next;
        }];
      },
      useRef(initial: unknown) {
        const index = refIndex++;
        return refs[index] ??= { current: initial };
      },
    };
    if (id === "react-native") return { StyleSheet: { create: (style: unknown) => style }, View: "View" };
    if (id.endsWith("/AppTypography")) return { AppText: "Text", AppTextInput: "Input" };
    if (id.endsWith("/AdminControls")) return { ActionButton: "Button", COLORS: {} };
    return nativeRequire(id);
  };
  new Function("module", "exports", "require", source)(module, module.exports, requireComponent);

  function walk(value: unknown): ElementProps[] {
    if (Array.isArray(value)) return value.flatMap(walk);
    if (!isValidElement<ElementProps>(value)) return [];
    return [value.props, ...walk(value.props.children)];
  }

  function render(props: AdminCurrentCouncilArchiveProps) {
    stateIndex = refIndex = 0;
    return walk(module.exports.default(props));
  }
  return render;
}

test("보내기 전에는 그대로 두고 올바른 대수로 확인했을 때 한 번만 이동한다", async () => {
  const render = renderHarness();
  const calls: number[] = [];
  let resolveArchive!: (success: boolean) => void;
  const props = {
    available: true,
    savedCouncil: { title: "원우회", intro: "제30대 원우회 인사말입니다." },
    onArchive: (councilNumber: number) => {
      calls.push(councilNumber);
      return new Promise<boolean>(resolve => { resolveArchive = resolve; });
    },
  };
  render(props).find(item => item.label === "역대 원우회로 보내기")?.onPress?.();
  assert.deepEqual(calls, []);
  assert.equal(render(props).find(item => item.onChangeText)?.value, "30");
  render(props).find(item => item.onChangeText)?.onChangeText?.("10000");
  assert.equal(render(props).find(item => item.label === "이동 확정")?.disabled, true);
  render(props).find(item => item.onChangeText)?.onChangeText?.("31");
  const confirm = render(props).find(item => item.label === "이동 확정");
  assert.equal(confirm?.disabled, false);
  confirm?.onPress?.();
  confirm?.onPress?.();
  assert.deepEqual(calls, [31]);
  assert.equal(render(props).find(item => item.label === "이동 중")?.disabled, true);
  resolveArchive(false);
  await Promise.resolve();
  assert.equal(render(props).find(item => item.onChangeText)?.value, "31");
  render(props).find(item => item.label === "이동 확정")?.onPress?.();
  resolveArchive(true);
  await Promise.resolve();
  assert.equal(render(props).find(item => item.onChangeText), undefined);
});

test("대수가 모호하면 입력을 비워 두고, 저장된 소개가 바뀌면 확인 화면을 닫는다", () => {
  const render = renderHarness();
  const props = {
    available: true,
    savedCouncil: { title: "제29대 원우회", intro: "제30대 원우회 인사말" },
    onArchive: async () => false,
  };
  assert.equal(render({ ...props, disabled: true }).find(item => item.label === "역대 원우회로 보내기")?.disabled, true);
  render(props).find(item => item.label === "역대 원우회로 보내기")?.onPress?.();
  assert.equal(render(props).find(item => item.onChangeText)?.value, "");
  const updated = { ...props, savedCouncil: { title: "30대 원우회", intro: "인사말" } };
  assert.equal(render(updated).find(item => item.onChangeText), undefined);
  render(updated).find(item => item.label === "역대 원우회로 보내기")?.onPress?.();
  assert.equal(render(updated).find(item => item.onChangeText)?.value, "30");
});
