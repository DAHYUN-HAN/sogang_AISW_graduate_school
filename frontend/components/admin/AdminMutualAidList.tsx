import { useState } from "react";
import { Platform } from "react-native";

import type { PostListItem } from "../../types";
import { formatCohortName } from "../../utils/userLabel";
import { MutualAidAdminCard } from "./AdminControls";
import AdminRequestPanel from "./AdminRequestPanel";

export default function AdminMutualAidList({ items }: { items: PostListItem[] }) {
  const [selected, setSelected] = useState<PostListItem | null>(null);

  return (
    <>
      {items.map((item) => (
        <MutualAidAdminCard key={item.id} item={item} onOpen={Platform.OS === "web" ? () => setSelected(item) : undefined} />
      ))}
      {selected ? (
        <AdminRequestPanel
          key={selected.id}
          item={{ id: selected.id, kind: "mutual_aid", author_label: formatCohortName(selected.author_cohort, selected.author_nickname) }}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </>
  );
}
