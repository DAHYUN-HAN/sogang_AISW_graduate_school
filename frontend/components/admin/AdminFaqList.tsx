import { Ionicons } from "@expo/vector-icons";
import { useId, useRef, useState, type DragEvent } from "react";
import { Platform } from "react-native";
import type { FAQItem } from "../../types";
import { moveFaqOrder, type FaqDropPosition } from "../../utils/adminFaqOrder";
import { BOARD_WEB_COLORS, BoardSectionTitle } from "./AdminBoardTheme";
import { FAQCard } from "./AdminControls";

type DropTarget = { id: number; position: FaqDropPosition };

function dropPosition(event: DragEvent<HTMLDivElement>): FaqDropPosition {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  return event.clientY < top + height / 2 ? "before" : "after";
}

export function AdminFaqList({ items, saving, onEdit, onDelete, onReorder }: {
  items: FAQItem[];
  saving: boolean;
  onEdit: (item: FAQItem) => void;
  onDelete: (item: FAQItem) => void;
  onReorder: (ids: number[], expectedIds: number[]) => void;
}) {
  const helpId = useId();
  const drag = useRef<{ id: number; expectedIds: number[] } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);

  if (Platform.OS !== "web") {
    return items.map(item => <FAQCard key={item.id} item={item} onEdit={onEdit} onDelete={onDelete} />);
  }
  if (!items.length) return null;

  const canDrag = items.length > 1 && !saving;

  const finishDrag = () => {
    drag.current = null;
    setDragging(null);
    setTarget(null);
  };

  const move = (expectedIds: number[], sourceId: number, targetId: number, position: FaqDropPosition) => {
    if (!canDrag) return;
    const nextOrder = moveFaqOrder(expectedIds, sourceId, targetId, position);
    if (nextOrder) onReorder(nextOrder, expectedIds);
  };

  return (
    <section aria-label="FAQ 목록">
      <BoardSectionTitle>FAQ 목록</BoardSectionTitle>
      {items.length > 1 ? (
        <p id={helpId} style={{ margin: "4px 0 8px", color: BOARD_WEB_COLORS.muted, fontSize: 13 }}>
          왼쪽 손잡이를 끌거나, 손잡이에 포커스를 두고 위아래 방향키로 순서를 바꿀 수 있습니다.
        </p>
      ) : null}
      <div role="status" style={{ color: BOARD_WEB_COLORS.muted, fontSize: 13 }}>
        {saving ? "순서 저장 중…" : null}
      </div>
      <div role="list">
        {items.map((item, index) => (
          <div
            key={item.id}
            role="listitem"
            data-faq-id={item.id}
            style={{
              position: "relative",
              display: "grid",
              gridTemplateColumns: items.length > 1 ? "40px minmax(0, 1fr)" : "minmax(0, 1fr)",
              background: BOARD_WEB_COLORS.surface,
              opacity: item.id === dragging ? 0.55 : 1,
            }}
            onDragOver={event => {
              if (!drag.current || !canDrag) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              const position = dropPosition(event);
              setTarget(current => {
                if (drag.current?.id === item.id) return null;
                return current?.id === item.id && current.position === position ? current : { id: item.id, position };
              });
            }}
            onDragLeave={event => {
              if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
              setTarget(current => current?.id === item.id ? null : current);
            }}
            onDrop={event => {
              const snapshot = drag.current;
              if (!snapshot) return;
              event.preventDefault();
              finishDrag();
              move(snapshot.expectedIds, snapshot.id, item.id, dropPosition(event));
            }}
          >
            {items.length > 1 ? (
              <button
                type="button"
                aria-label={`순서 이동: ${item.question}`}
                aria-describedby={helpId}
                aria-disabled={!canDrag}
                draggable={canDrag}
                style={{
                  alignSelf: "start", display: "grid", placeItems: "center", marginTop: 16,
                  width: 32, height: 32, padding: 0, background: BOARD_WEB_COLORS.surface,
                  color: BOARD_WEB_COLORS.muted, border: `1px solid ${BOARD_WEB_COLORS.border}`, borderRadius: 6,
                  cursor: canDrag ? (dragging === item.id ? "grabbing" : "grab") : "default",
                }}
                onDragStart={event => {
                  const row = event.currentTarget.parentElement;
                  if (!row || !canDrag) {
                    event.preventDefault();
                    return;
                  }
                  const { left, top } = row.getBoundingClientRect();
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", String(item.id));
                  event.dataTransfer.setDragImage(row, event.clientX - left, event.clientY - top);
                  drag.current = { id: item.id, expectedIds: items.map(entry => entry.id) };
                  setDragging(item.id);
                }}
                onDragEnd={finishDrag}
                onKeyDown={event => {
                  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                  event.preventDefault();
                  const up = event.key === "ArrowUp";
                  const next = items[index + (up ? -1 : 1)];
                  if (next) move(items.map(entry => entry.id), item.id, next.id, up ? "before" : "after");
                }}
              >
                <Ionicons name="reorder-three-outline" size={22} color={BOARD_WEB_COLORS.muted} />
              </button>
            ) : null}
            <FAQCard item={item} onEdit={onEdit} onDelete={onDelete} />
            {target?.id === item.id ? (
              <span aria-hidden="true" style={{
                position: "absolute", left: 0, right: 0, [target.position === "before" ? "top" : "bottom"]: 0,
                height: 3, borderRadius: 2, background: BOARD_WEB_COLORS.primary, pointerEvents: "none", zIndex: 1,
              }} />
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
