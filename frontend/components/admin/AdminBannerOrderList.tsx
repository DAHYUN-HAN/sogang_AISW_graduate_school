import { Ionicons } from "@expo/vector-icons";
import { useId, useRef, useState, type DragEvent } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";

import type { BannerItem } from "../../types";
import { bannerDropSide, moveBannerOrder, type BannerDropPosition } from "../../utils/adminBannerOrder";
import { formatBoardDateTime } from "../../utils/dateFormat";
import { AppText as Text } from "../AppTypography";
import MediaImage from "../MediaImage";
import { ActionButton, COLORS, StatusText } from "./AdminControls";

const moves = [
  { step: -1, label: "위로 이동", icon: "chevron-up" },
  { step: 1, label: "아래로 이동", icon: "chevron-down" },
] as const;

type DropTarget = { id: number; position: BannerDropPosition; inset: number };
type BannerDrag = { id: number; expectedIds: number[] };

type ListProps = {
  items: readonly BannerItem[];
  selectedId: number | null;
  maxHeight?: number;
  orderDisabled: boolean;
  hideDisabled: boolean;
  selectionDisabled: boolean;
  saving: boolean;
  onSelect: (item: BannerItem) => void;
  onHide: (item: BannerItem) => void;
  onReorder: (orderedIds: number[], expectedIds: number[]) => Promise<void>;
};

export default function AdminBannerOrderList({
  items, selectedId, maxHeight, orderDisabled, hideDisabled, selectionDisabled, saving,
  onSelect, onHide, onReorder,
}: ListProps) {
  const helpId = useId();
  const viewport = useRef<HTMLDivElement | null>(null);
  const drag = useRef<BannerDrag | null>(null);
  const submitting = useRef(false);
  const [dragging, setDragging] = useState<number | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const canMove = items.length > 1 && !orderDisabled && !saving;

  const finish = () => {
    drag.current = null;
    setDragging(null);
    setTarget(null);
  };

  const submit = async (expected: number[], source: number, destination: number, position: BannerDropPosition) => {
    if (!canMove || submitting.current) return;
    const ordered = moveBannerOrder(expected, source, destination, position);
    if (!ordered) return;
    submitting.current = true;
    try {
      await onReorder(ordered, expected);
    } finally {
      submitting.current = false;
    }
  };

  const adjacent = (item: BannerItem, index: number, step: -1 | 1) => {
    const neighbor = items[index + step];
    if (neighbor) void submit(items.map(banner => banner.id), item.id, neighbor.id, step < 0 ? "before" : "after");
  };

  const dropSide = (event: DragEvent<HTMLDivElement>) => {
    const bounds = viewport.current?.getBoundingClientRect();
    const windowHeight = window.innerHeight;
    return bannerDropSide(event.clientY, event.currentTarget.getBoundingClientRect(), {
      top: Math.max(0, bounds?.top ?? 0),
      bottom: Math.min(windowHeight, bounds?.bottom ?? windowHeight),
    });
  };

  const rows = items.map((item, index) => {
    const rank = index + 1;
    const name = `${rank}번째 배너`;
    const selected = selectedId === item.id;
    const image = item.image_urls?.mobile ?? item.image_url;
    const content = (
      <View style={[styles.item, selected && styles.selectedItem]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name} 선택`}
          accessibilityState={{ disabled: selectionDisabled }}
          aria-pressed={selected}
          disabled={selectionDisabled}
          onPress={() => onSelect(item)}
          style={styles.selection}
        >
          <View style={styles.header}>
            <Text style={styles.title}>{name}</Text>
            <StatusText active={item.is_active} activeLabel="표시 설정" />
          </View>
          <View style={styles.details}>
            <View style={styles.thumbnail}>
              {image
                ? <MediaImage media={{ url: image }} resizeMode="cover" style={{ width: "100%", height: "100%" }} />
                : <Ionicons name="image-outline" color={COLORS.muted} size={22} />}
            </View>
            <Text style={styles.itemName} numberOfLines={2}>{item.title || "이미지 배너"}</Text>
          </View>
          <Text style={styles.muted}>
            {item.starts_at ? formatBoardDateTime(item.starts_at) : "시작 제한 없음"}{"\n"}
            {item.ends_at ? `~ ${formatBoardDateTime(item.ends_at)}` : "종료 제한 없음"}
          </Text>
        </Pressable>
        <View style={styles.actions}>
          <ActionButton label={selected ? "수정 중" : "선택/수정"} tone="outline" disabled={selectionDisabled} onPress={() => onSelect(item)} />
          <ActionButton label="숨김" icon="eye-off-outline" tone="outline" disabled={hideDisabled || !item.is_active} onPress={() => onHide(item)} />
          {items.length > 1 && (
            <View style={styles.moveButtons}>
              {moves.map(({ step, label, icon }) => {
                const disabled = !canMove || !items[index + step];
                return (
                  <Pressable
                    key={step}
                    accessibilityRole="button"
                    accessibilityLabel={`${name} ${label}`}
                    accessibilityState={{ disabled }}
                    disabled={disabled}
                    hitSlop={4}
                    onPress={() => adjacent(item, index, step)}
                    style={[styles.moveButton, disabled && styles.disabledMove]}
                  >
                    <Ionicons accessible={false} name={icon} size={16} color={COLORS.text} />
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </View>
    );

    if (Platform.OS !== "web") return <View key={item.id}>{content}</View>;

    return (
      <div
        key={item.id}
        data-banner-id={item.id}
        role="listitem"
        style={{ position: "relative", display: "grid", minWidth: 0,
          gridTemplateColumns: items.length > 1 ? "38px minmax(0, 1fr)" : "minmax(0, 1fr)",
          opacity: dragging === item.id ? 0.55 : 1 }}
        onDragOver={event => {
          const source = drag.current;
          if (!source || !canMove) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          if (source.id === item.id) {
            setTarget(null);
            return;
          }
          const next = { id: item.id, ...dropSide(event) };
          setTarget(current => current?.id === next.id && current.position === next.position && current.inset === next.inset ? current : next);
        }}
        onDragLeave={event => {
          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
          setTarget(current => current?.id === item.id ? null : current);
        }}
        onDrop={event => {
          const source = drag.current;
          if (!source) return;
          event.preventDefault();
          const { position } = dropSide(event);
          finish();
          if (source.expectedIds.length !== items.length || items.some((banner, i) => banner.id !== source.expectedIds[i])) return;
          void submit(source.expectedIds, source.id, item.id, position);
        }}
      >
        {items.length > 1 && (
          <button
            type="button"
            aria-label={`${name} 순서 이동`}
            aria-describedby={helpId}
            aria-disabled={!canMove}
            draggable={canMove}
            style={{
              alignSelf: "start", display: "grid", placeItems: "center", marginTop: 20,
              width: 32, height: 32, padding: 0,
              background: COLORS.surface, color: COLORS.muted, border: `1px solid ${COLORS.border}`, borderRadius: 6,
              cursor: canMove ? (dragging === item.id ? "grabbing" : "grab") : "default", opacity: canMove ? 1 : 0.4,
            }}
            onDragStart={event => {
              if (!canMove || submitting.current) {
                event.preventDefault();
                return;
              }
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", String(item.id));
              drag.current = { id: item.id, expectedIds: items.map(banner => banner.id) };
              setDragging(item.id);
            }}
            onDragEnd={finish}
            onKeyDown={event => {
              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
              event.preventDefault();
              adjacent(item, index, event.key === "ArrowUp" ? -1 : 1);
            }}
          >
            <Ionicons accessible={false} name="reorder-three-outline" size={22} color={COLORS.muted} />
          </button>
        )}
        {content}
        {canMove && target?.id === item.id && (
          <span aria-hidden="true" data-drop-position={target.position} style={{
            position: "absolute", left: 0, right: 0,
            [target.position === "before" ? "top" : "bottom"]: target.inset,
            height: 3, borderRadius: 2, background: COLORS.primary, pointerEvents: "none", zIndex: 1,
          }} />
        )}
      </div>
    );
  });

  if (items.length === 0) return null;

  return (
    <>
      {items.length > 1 && (
        <Text nativeID={helpId} style={styles.muted}>
          {Platform.OS === "web" ? "손잡이를 끌거나 위·아래 버튼으로 순서를 바꿀 수 있습니다." : "위·아래 버튼으로 순서를 바꿀 수 있습니다."}
        </Text>
      )}
      {saving && <Text accessibilityLiveRegion="polite" style={styles.muted}>배너 순서 저장 중</Text>}
      {Platform.OS === "web" ? (
        <div
          ref={viewport}
          role="list"
          aria-label="배너 목록"
          style={maxHeight === undefined ? undefined : { maxHeight, overflowY: "auto" }}
        >
          {rows}
        </div>
      ) : (
        <ScrollView style={{ maxHeight }} contentContainerStyle={{ flexGrow: 1 }}>{rows}</ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  item: { paddingVertical: 20, borderBottomWidth: 1, borderColor: COLORS.border },
  selectedItem: { borderLeftWidth: 3, borderLeftColor: COLORS.primary, paddingLeft: 12 },
  selection: { gap: 12 },
  header: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 },
  title: { fontSize: 15, color: COLORS.text, fontWeight: "600" },
  details: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumbnail: { width: 80, height: 50, borderRadius: 6, overflow: "hidden", backgroundColor: "#F7F8FA", alignItems: "center", justifyContent: "center" },
  itemName: { flex: 1, minWidth: 0, color: COLORS.text, fontSize: 13, fontWeight: "500" },
  muted: { color: COLORS.muted, fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 12 },
  moveButtons: { flexDirection: "row", gap: 4 },
  moveButton: {
    width: 34, height: 34, alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderRadius: 6, borderColor: COLORS.border, backgroundColor: COLORS.surface,
  },
  disabledMove: { opacity: 0.4 },
});
