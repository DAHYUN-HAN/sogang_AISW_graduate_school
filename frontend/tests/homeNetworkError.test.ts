import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { AxiosError } from "axios";
import ts from "typescript";
import { isNetworkError } from "../utils/networkError";
import { enabledRefetch, refreshQueries } from "../utils/pullToRefresh";
import { HOME_ALUMNI_DIRECTORY_URL } from "../utils/homeAlumniDirectory";

const source = ts.createSourceFile("home.tsx", readFileSync("app/(tabs)/(home,notices,community,participation,council)/home.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const screen = source.statements.find((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === "HomeScreen")!;
const js = ts.transpileModule(screen.getText(source).replace("export default ", "") + "\ntree = HomeScreen();", {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
}).outputText;
type Element = { type: unknown; props: Record<string, any>; children: any[] };
function render(errors: Record<string, unknown>) {
  const retries: string[] = [];
  const openedLinks: string[] = [];
  const query = (key: string) => ({ data: { data: [] }, isError: Boolean(errors[key]), error: errors[key], isLoading: false, isRefetching: false,
    refetch: async () => { retries.push(key); } });
  const board = query("boards");
  const bindings: Record<string, any> = {
    React: { Fragment: "Fragment", createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({ type, props: props ?? {}, children }) },
    useSafeAreaInsets: () => ({ top: 0 }), useUserStore: (selector: any) => selector({ user: { nickname: "테스트" }, isAuthenticated: true }),
    useState: (initial: any) => [typeof initial === "function" ? initial() : initial, () => {}],
    useFocusEffect() {}, useCallback: (fn: any) => fn, useEffect() {}, useRef: (current: any) => ({ current }), useNavigation: () => ({}), useMemo: (fn: any) => fn(),
    currentKoreaMonth: () => new Date(2026, 9, 1), calendarMonthWindowRange: () => ({ start: "2026-10-01", end: "2026-10-31" }),
    useBoardsQuery: () => ({ ...board, isError: board.isError, error: board.error }), flattenBoards: () => [],
    isNoticeContentBoard: () => false, findBoardId: () => 7, ALBUM_BOARD_SLUGS: [],
    useQuery: ({ queryKey }: any) => query(queryKey[0] === "home" ? queryKey[1] : queryKey[0]),
    bannerApi: {}, postApi: {}, eventApi: {}, notificationApi: {}, keepPreviousData: undefined, HOME_ALBUM_LIMIT: 10,
    HOME_ALUMNI_DIRECTORY_URL,
    Linking: { openURL: async (url: string) => { openedLinks.push(url); } },
    useToast: () => ({ toast: null, showToast() {}, hideToast() {} }),
    isNetworkError, enabledRefetch, refreshQueries, styles: { content: {}, networkErrorContent: { flexGrow: 1, backgroundColor: "#FFFFFF" }, networkErrorBody: { backgroundColor: "#FFFFFF" } },
    COLORS: { primary: "#2761FF" }, tree: undefined,
  };
  for (const name of ["ScrollView", "RefreshControl", "View", "Text", "IconButton", "BellIcon", "ProfileIcon", "NetworkErrorState", "ActivityIndicator", "HomeErrorState", "HomeBannerCarousel", "SectionHeader", "NoticeList", "CalendarCard", "AlbumStrip", "Pressable", "ForwardIcon", "Toast", "MyPageDrawer"]) bindings[name] = name;
  runInNewContext(js, bindings);
  const nodes: Element[] = [];
  function walk(value: any) { if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === "object" && "children" in value) { nodes.push(value); value.children.forEach(walk); } }
  walk(bindings.tree);
  // 맨 바깥은 토스트를 함께 담는 View라서 스크롤 화면을 찾아 돌려준다.
  const scroll = nodes.find((node) => node.type === "ScrollView") as Element;
  return { nodes, tree: scroll, retries, openedLinks };
}

test("여러 홈 요청이 연결에 실패해도 흰 배경의 오류 화면은 하나만 표시하고 모두 재시도한다", async () => {
  const network = new AxiosError("Network Error", "ERR_NETWORK");
  const { nodes, tree, retries } = render({ boards: network, banners: network, notices: network, events: network, album: network });
  const errors = nodes.filter(node => node.type === "NetworkErrorState");
  assert.equal(errors.length, 1);
  assert.equal(nodes.some(node => ["HomeErrorState", "NoticeList", "AlbumStrip", "CalendarCard", "SectionHeader"].includes(String(node.type))), false);
  assert.equal(tree.props.contentContainerStyle[1].backgroundColor, "#FFFFFF");
  errors[0].props.onRetry();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(retries.sort(), ["album", "banners", "boards", "events", "notices", "notifications"]);
});

test("일정 하나의 연결 실패도 통합하고 서버 응답 오류와 복구 후에는 정상 홈을 표시한다", () => {
  assert.equal(render({ events: new AxiosError("timeout", "ETIMEDOUT") }).nodes.filter(node => node.type === "NetworkErrorState").length, 1);
  for (const errors of [{ events: new Error("server error") }, {}]) {
    const { nodes } = render(errors);
    assert.equal(nodes.some(node => node.type === "NetworkErrorState"), false);
    assert.equal(nodes.some(node => node.type === "NoticeList"), true);
  }
});

test("홈은 인기 게시글 섹션을 생성하지 않고 사진첩을 표시한다", () => {
  const { nodes } = render({});
  assert.equal(nodes.some(node => node.type === "HomePopularPostsSection"), false);
  assert.equal(nodes.some(node => node.type === "AlbumStrip"), true);
});

test("홈 동문회 주소록은 게시판 없이도 지정된 리멤버 링크를 연다", () => {
  const { nodes, openedLinks } = render({});
  const directory = nodes.find(node => node.props.accessibilityLabel === "동문회 주소록");
  assert.ok(directory);
  directory.props.onPress();
  assert.deepEqual(openedLinks, ["https://app.rmbr.in/SPbmZjUxRzb"]);
});
