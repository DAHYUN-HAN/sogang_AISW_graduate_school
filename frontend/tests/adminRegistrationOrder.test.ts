import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import { isValidElement } from "react";
import ts from "typescript";

type Props = {
  children?: unknown;
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress?: () => void;
  rows?: { cells: unknown[] }[];
};

const path = resolve("components/admin/pages/AdminRegistrationWebPage.tsx");
const source = ts.transpileModule(readFileSync(path, "utf8"), {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
}).outputText;
const nativeRequire = createRequire(path);

function renderRegistration(majorOrderSaving = false) {
  const moves: [number, number][] = [];
  const module = { exports: {} as { default: () => unknown } };
  new Function("module", "exports", "require", source)(module, module.exports, (id: string) => {
    if (id === "react") return { useState: (value: unknown) => [value, () => {}], useEffect: () => {} };
    if (id === "react-native") return {
      ActivityIndicator: "Spinner", Modal: "Modal", Pressable: "Button", ScrollView: "ScrollView",
      StyleSheet: { create: (value: unknown) => value }, View: "View",
    };
    if (id.endsWith("/AppTypography")) return { AppText: "Text", AppTextInput: "TextInput" };
    if (id.endsWith("/AdminBoardTheme")) return { BOARD_WEB_COLORS: {}, BOARD_WEB_STYLES: {} };
    if (id.endsWith("/AdminTable")) return { default: "AdminTable" };
    if (id.endsWith("/AdminWorkspace")) return {
      useAdminWorkspace: () => ({
        adminMajors: [
          { id: 7, name: "전공 A", sort_order: 10, is_active: true },
          { id: 9, name: "전공 B", sort_order: 20, is_active: false },
        ],
        adminMajorsQuery: {}, majorOrderSaving,
        handleMoveMajor: (id: number, offset: number) => { moves.push([id, offset]); },
      }),
    };
    return nativeRequire(id);
  });

  function walk(value: unknown): Props[] {
    if (Array.isArray(value)) return value.flatMap(walk);
    if (!isValidElement<Props>(value)) return [];
    if (typeof value.type === "function") return walk((value.type as (props: Props) => unknown)(value.props));
    return [value.props, ...walk(value.props.children)];
  }

  const table = walk(module.exports.default()).find(props => props.rows);
  assert.ok(table?.rows);
  return { rows: table.rows.map(row => walk(row.cells)), moves };
}

test("shows contiguous major positions and enables only available moves", () => {
  const { rows, moves } = renderRegistration();
  assert.deepEqual(rows.map(row => row.find(({ children }) => typeof children === "number")?.children), [1, 2]);
  assert.equal(rows[0].find(item => item.accessibilityLabel === "전공 A 위로 이동")?.disabled, true);
  assert.equal(rows[1].find(item => item.accessibilityLabel === "전공 B 아래로 이동")?.disabled, true);
  const move = rows[1].find(item => item.accessibilityLabel === "전공 B 위로 이동");
  assert.equal(move?.disabled, false);
  move?.onPress?.();
  assert.deepEqual(moves, [[9, -1]]);
});

test("disables major order buttons while saving", () => {
  const { rows } = renderRegistration(true);
  const moveButtons = rows.flat().filter(props => /(위로|아래로) 이동$/.test(props.accessibilityLabel ?? ""));
  assert.equal(moveButtons.length, 4);
  assert.ok(moveButtons.every(props => props.disabled));
});
