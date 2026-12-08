import { ScrollView, StyleSheet } from "react-native";
import { AppText as Text } from "./AppTypography";
import BottomSheet from "./BottomSheet";
import { SheetCheckIcon } from "./icons";
import LoadingState from "./LoadingState";
import SheetRow from "./SheetRow";

// 아래에서 올라오는 고르기 시트(피그마 Component/DropdownSheet-Template). 글쓰기의 게시판·동아리·스터디·
// 네트워킹·경조사 종류·관계, 회원가입·프로필의 전공, 프로필 사진 변경이 모두 이 시트를 쓴다.
const COLORS = {
  primary: "#2761FF",
  muted: "#6B7280",
};

export type SelectionOption = { key: string; label: string };

export default function SelectionSheet({
  visible,
  title,
  options,
  emptyText,
  loading = false,
  selectedKey,
  onClose,
  onSelect,
}: {
  visible: boolean;
  title: string;
  options: SelectionOption[];
  // 목록이 비었을 때 문구. 없으면 아무것도 보이지 않는다.
  emptyText?: string;
  // 목록을 받는 중이면 빈 문구 대신 피그마 공통 로딩을 보인다.
  loading?: boolean;
  selectedKey?: string;
  onClose: () => void;
  onSelect: (option: SelectionOption) => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} style={styles.sheet}>
      <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
        {options.length === 0 && loading ? <LoadingState compact /> : null}
        {options.length === 0 && !loading && emptyText ? <Text style={styles.empty}>{emptyText}</Text> : null}
        {options.map((option, index) => {
          const active = option.key === selectedKey;
          return (
            <SheetRow
              key={option.key}
              label={option.label}
              // 디자인처럼 구분선은 항목 사이에만 두고 마지막 항목 아래에는 긋지 않는다.
              last={index === options.length - 1}
              labelStyle={active ? styles.labelActive : null}
              right={active ? <SheetCheckIcon color={COLORS.primary} /> : null}
              onPress={() => onSelect(option)}
            />
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    maxHeight: "70%",
  },
  labelActive: {
    color: COLORS.primary,
    fontWeight: "500",
  },
  empty: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: "700",
    paddingVertical: 24,
  },
});
