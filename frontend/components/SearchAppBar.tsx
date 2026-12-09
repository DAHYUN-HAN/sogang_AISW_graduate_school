import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppTextInput as TextInput } from "./AppTypography";
import { BackIcon, ClearSearchIcon, SearchIcon } from "./icons";

// 검색 중 맨 위 상단 바. 공지·커뮤니티·스터디 인증 검색이 같이 쓴다.
// 피그마 검색 화면(Notice/Search, Community/Search, StudyVerifyFeed-Search 등 7개)이 모두 같은 모양이다.
// - 상태 표시줄 아래 높이 100. 검색 칸(높이 44)이 위에서 28에 놓여 가운데가 50이다.
// - 뒤로 화살표는 다른 상단 바와 같은 BackIcon(22 칸 x16, 모양 8×14가 x22)이고,
//   검색 칸은 x48에서 시작해 오른쪽 16에서 끝난다(폭 296, 피그마 12/09).
// 상태 표시줄이 없는 기기도 일반 상단 바(utils/appBar)처럼 위쪽을 최소 10 띄운다.
const TEXT = "#15171C";
const SUBTLE = "#8A919C";
const HEIGHT = 100;
const BAR_HEIGHT = 44;
const BAR_TOP = 28;
const MIN_TOP_INSET = 10;

type Props = {
  value: string;
  onChangeText: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  onBack: () => void;
  backLabel?: string;
  autoFocus?: boolean;
  placeholder?: string;
  backgroundColor?: string;
};

export default function SearchAppBar({
  value,
  onChangeText,
  onSubmit,
  onClear,
  onBack,
  backLabel = "뒤로",
  autoFocus,
  placeholder = "검색어를 입력하세요",
  backgroundColor = "#FFFFFF",
}: Props) {
  const insets = useSafeAreaInsets();
  const top = Math.max(insets.top, MIN_TOP_INSET);
  return (
    <View style={[styles.bar, { backgroundColor, height: top + HEIGHT, paddingTop: top + BAR_TOP }]}>
      <Pressable accessibilityLabel={backLabel} accessibilityRole="button" hitSlop={12} onPress={onBack} style={styles.backButton}>
        <BackIcon size={22} color={TEXT} />
      </Pressable>
      <View style={styles.searchBar}>
        <SearchIcon size={18} color={SUBTLE} />
        <TextInput
          autoFocus={autoFocus}
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmit}
          returnKeyType="search"
          placeholder={placeholder}
          placeholderTextColor="#A6ACB7" // 피그마 12/09(20번): 입력 전 안내 문구. 돋보기는 #8A919C 그대로
          style={[styles.input, { outlineStyle: "none" } as never]}
        />
        {value ? (
          <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" hitSlop={12} onPress={onClear}>
            <ClearSearchIcon />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 16,
  },
  backButton: {
    width: 22,
    height: BAR_HEIGHT,
    justifyContent: "center",
    marginRight: 10,
  },
  searchBar: {
    flex: 1,
    height: BAR_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F7F8FA",
    borderRadius: 999,
    paddingHorizontal: 16,
  },
  input: {
    flex: 1,
    minWidth: 0,
    color: TEXT,
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 22,
  },
});
