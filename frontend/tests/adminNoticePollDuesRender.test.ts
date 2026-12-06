import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import test from "node:test";
import ts from "typescript";
import type { NoticePollDuesReport, NoticePollQuestion } from "../types";

const question: NoticePollQuestion = {
  id: 6,
  title: "행사 참석",
  kind: "text",
  allow_multiple: false,
  options: [
    {id: 11, label: "미참석", media_id: null, vote_count: 16},
    {id: 10, label: "참석", media_id: null, vote_count: 62},
  ],
};

const summaries = [
  {option_id: 11, total: 16, paid: 15, unpaid: 1, unmatched: 0},
  {option_id: 10, total: 62, paid: 58, unpaid: 3, unmatched: 1},
];

type Node = {type: unknown; props: Record<string, any>};

function harness(pollQuestion: NoticePollQuestion = question, bulkCandidateCount = 0) {
  const path = join(process.cwd(), "components/admin/AdminNoticePollDues.tsx");
  const nativeRequire = createRequire(path);
  const react = nativeRequire("react");
  const states: unknown[] = [];
  const reportFilters: (number | undefined)[] = [];
  let index = 0;
  const module = {exports: {} as {default: (props: unknown) => unknown}};
  const native = {
    View: "View", Pressable: "Pressable", ScrollView: "ScrollView", TextInput: "TextInput", ActivityIndicator: "ActivityIndicator",
    useWindowDimensions: () => ({width: 390, height: 844}),
    StyleSheet: {create: (value: unknown) => value},
  };
  const loader = (id: string) => {
    if (id === "react") return {...react, useEffect: () => {},
      useRef: (initial: unknown) => {
        const i = index++;
        if (!(i in states)) states[i] = {current: initial};
        return states[i];
      },
      useState: (initial: unknown) => {
        const i = index++;
        if (!(i in states)) states[i] = typeof initial === "function" ? (initial as () => unknown)() : initial;
        return [states[i], (value: unknown) => {
          states[i] = typeof value === "function" ? (value as (v: unknown) => unknown)(states[i]) : value;
        }];
      }};
    if (id === "react-native") return native;
    if (id === "@tanstack/react-query") return {
      useQueryClient: () => ({invalidateQueries: async () => {}, resetQueries: async () => {}}),
      useQuery: ({queryFn, enabled = true}: {queryFn: (context: {signal: AbortSignal}) => unknown; enabled?: boolean}) => ({
        data: enabled ? queryFn({signal: new AbortController().signal}) : undefined, isError: false, isFetching: false,
      }),
    };
    if (id.endsWith("/AppTypography")) return {AppText: "Text"};
    if (id.endsWith("DuesAdminPrimitives")) return {DuesAdminButton: "DuesAdminButton", DUES_ADMIN_WEB_COLORS: {}};
    if (id.endsWith("/services/api")) return {adminPollDuesApi: {
      report: (_post: number, _question: number, _generation: number, {option_id}: {option_id?: number}) => {
        reportFilters.push(option_id);
        const data: NoticePollDuesReport = {
          paid: {total: 1, items: [{user_id: 1, nickname: option_id === 10 ? "참석자A" : "다른응답자A", cohort: null,
            major: null, answers: [], payment_scope: "ALL", once_board_name: null, roster_member_id: null}]},
          unpaid: {total: 0, items: []}, unmatched: {total: 0, items: []},
        };
        return {data};
      },
      responseSummary: () => ({data: summaries}),
      bulkCandidates: () => ({data: {items: Array.from({length: bulkCandidateCount}, () => ({})), snapshot: "a".repeat(64)}}),
    }};
    if (id.endsWith("/stores/userStore")) return {};
    return nativeRequire(id);
  };
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true,
  }}).outputText;
  new Function("module", "exports", "require", compiled)(module, module.exports, loader);
  function render() {
    index = 0;
    const nodes: Node[] = [];
    function walk(value: any) {
      if (Array.isArray(value)) return value.forEach(walk);
      if (!react.isValidElement(value)) return;
      if (typeof value.type === "function") return walk(value.type(value.props));
      nodes.push(value);
      walk(value.props.children);
    }
    walk(module.exports.default({postId: 40, question: pollQuestion, userId: 1, sessionGeneration: 3}));
    return nodes;
  }
  return {render, reportFilters};
}

function buttonWithLabel(nodes: Node[], expected: RegExp) {
  const button = nodes.find(({props}) => typeof props.accessibilityLabel === "string" && expected.test(props.accessibilityLabel));
  assert.ok(button, `Expected button ${expected}`);
  return button.props;
}

test("관리자 회비 보고서는 두 응답의 회비 현황을 함께 보여주고 참석 명단을 먼저 연다", () => {
  const view = harness();
  const initial = view.render();
  assert.equal(view.reportFilters.at(-1), 10);
  const attending = buttonWithLabel(initial, /^참석, 납부자 58명, 미납자 3명, 확인 필요 1명, 전체 62명$/);
  const absent = buttonWithLabel(initial, /^미참석, 납부자 15명, 미납자 1명, 확인 필요 0명, 전체 16명$/);
  assert.equal(attending.accessibilityState.selected, true);
  assert.equal(absent.accessibilityState.selected, false);
  absent.onPress();
  const changed = view.render();
  assert.equal(view.reportFilters.at(-1), 11);
  assert.equal(buttonWithLabel(changed, /^미참석,/).accessibilityState.selected, true);
  buttonWithLabel(changed, /^전체 응답$/).onPress();
  view.render();
  assert.equal(view.reportFilters.at(-1), undefined);
});

test("자동 대조된 응답자는 확정된 명부 연결이 생길 때까지 개별 확인을 유지한다", () => {
  const view = harness();
  buttonWithLabel(view.render(), /^참석자A 명부 확인$/);
});

test("참석 선택지가 없으면 편집기의 YES 응답 명단을 먼저 연다", () => {
  const view = harness({...question, options: [
    {...question.options[0], label: "NO"},
    {...question.options[1], label: "YeS"},
  ]});
  assert.equal(buttonWithLabel(view.render(), /^YeS,/).accessibilityState.selected, true);
  assert.equal(view.reportFilters.at(-1), 10);
});

test("확인 필요 인원이 없어도 저장 가능한 후보가 있으면 일괄 연결을 표시한다", () => {
  const view = harness(question, 2);
  assert.equal(view.render().find(({props}) => props.label === "일괄 연결 후보 2명")?.props.tone, "outline");
  assert.ok(!harness().render().some(({props}) => /^일괄 연결 후보/.test(props.label)));
});
