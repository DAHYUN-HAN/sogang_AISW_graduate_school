import { useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { AppText as Text } from "../../AppTypography";
import AdminBannerOrderList from "../AdminBannerOrderList";
import AdminBannerPostPicker from "../AdminBannerPostPicker";
import AdminBannerSchedule from "../AdminBannerSchedule";
import { ActionButton, BANNER_IMAGE_SLOTS, BannerImageSlot, BannerPreview, COLORS, Field } from "../AdminControls";
import { useAdminWorkspace } from "../AdminWorkspace";

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <View style={styles.section}>
    <View style={{ gap: 6 }}><Text style={styles.sectionTitle}>{title}</Text>{hint ? <Text style={styles.muted}>{hint}</Text> : null}</View>
    {children}
  </View>;
}

export default function AdminBannersPage() {
  const { width } = useWindowDimensions();
  const wide = Platform.OS === "web" && width >= 1280;
  const [previewSlot, setPreviewSlot] = useState<BannerImageSlot>("mobile");
  const {
    bannerDeleting, bannerForm, bannerHiding, bannerOrderSaving, bannerSaveMessage, bannerSaving, bannerUploadSlot, bannersQuery, boards,
    editingBannerId, handleDeleteBanner, handleEditBanner, handleHideBanner, handleReorderBanners, handleSaveBanner, handleUploadBannerImage,
    nextBannerPosition, previewBannerPosition, previewBannerTotal, resetBannerForm,
    selectedBannerPosition, setBannerForm, sortedBanners,
  } = useAdminWorkspace();
  const active = sortedBanners.filter((banner) => banner.is_active).length;
  const editorPending = bannerDeleting || bannerHiding || bannerSaving || bannerUploadSlot !== null;
  const mutationPending = editorPending || bannerOrderSaving;

  return <View style={{ gap: 28 }}>
    <View style={styles.summary}>
      {[["전체 배너", sortedBanners.length], ["표시 설정", active], ["숨김", sortedBanners.length - active]].map(([label, count]) =>
        <View key={label} style={{ minWidth: 120, gap: 12 }}><Text style={styles.muted}>{label}</Text><Text style={styles.metric}>{count}개</Text></View>)}
    </View>
    <View style={{ flexDirection: wide ? "row" : "column", alignItems: "flex-start", gap: 32 }}>
      <View style={{ width: wide ? 300 : "100%", gap: 16 }}>
        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>배너 목록</Text><ActionButton label="신규 배너" icon="add-outline" tone="outline" disabled={editorPending} onPress={resetBannerForm} /></View>
        {bannersQuery.isLoading ? <ActivityIndicator /> : null}
        {bannersQuery.isError ? <View style={{ gap: 10 }}><Text style={styles.muted}>배너 목록을 불러오지 못했습니다.</Text><ActionButton label="배너 다시 시도" tone="outline" onPress={() => void bannersQuery.refetch()} /></View> : null}
        {!bannersQuery.isLoading && !bannersQuery.isError && sortedBanners.length === 0 ? <Text style={[styles.muted, { paddingVertical: 24 }]}>등록된 배너가 없습니다.</Text> : null}
        <AdminBannerOrderList
          items={sortedBanners}
          selectedId={editingBannerId}
          maxHeight={wide ? undefined : 310}
          orderDisabled={mutationPending || bannersQuery.isFetching || bannersQuery.isError}
          hideDisabled={mutationPending}
          selectionDisabled={editorPending}
          saving={bannerOrderSaving}
          onSelect={handleEditBanner}
          onHide={handleHideBanner}
          onReorder={handleReorderBanners}
        />
      </View>

      <View style={{ flex: 1, minWidth: 0, width: wide ? undefined : "100%", gap: 28 }}>
        <View style={styles.sectionHeader}>
          <Text style={styles.editorTitle}>{editingBannerId ? `${selectedBannerPosition ?? "-"}번째 배너 수정` : `${nextBannerPosition}번째 배너 등록`}</Text>
          {editingBannerId ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <ActionButton label={bannerDeleting ? "삭제 중" : "배너 삭제"} icon="trash-outline" tone="danger"
                disabled={mutationPending} onPress={() => handleDeleteBanner(editingBannerId)} />
              <ActionButton label="취소" tone="outline" disabled={editorPending} onPress={resetBannerForm} />
            </View>
          ) : null}
        </View>
        {bannerSaveMessage ? <View accessibilityRole={bannerSaveMessage.tone === "error" ? "alert" : undefined} accessibilityLiveRegion={bannerSaveMessage.tone === "error" ? undefined : "polite"} style={{ borderLeftWidth: 3, borderColor: bannerSaveMessage.tone === "error" ? COLORS.error : bannerSaveMessage.tone === "success" ? COLORS.success : COLORS.primary, paddingVertical: 10, paddingLeft: 14 }}>
          <Text style={{ fontSize: 13, color: bannerSaveMessage.tone === "error" ? COLORS.error : COLORS.text }}>{bannerSaveMessage.text}</Text>
        </View> : null}

        <Section title="배너 이미지" hint="문구는 이미지에 포함해주세요. 모바일·태블릿·데스크톱 중 하나 이상 등록하면 됩니다.">
          <View style={{ flexDirection: wide ? "row" : "column", gap: 20 }}>
          {BANNER_IMAGE_SLOTS.map((slot) => {
            const field = `${slot.key}_image_url` as const;
            return <View key={slot.key} style={[styles.imageRow, wide && { flex: 1, minWidth: 0 }]}>
              <View style={[styles.sectionHeader, wide && { flexDirection: "column", alignItems: "stretch" }]}>
                <View style={{ flex: 1, gap: 5 }}><Text style={styles.label}>{slot.label}</Text><Text style={styles.muted}>{slot.hint}</Text></View>
                <ActionButton label={bannerUploadSlot === slot.key ? "업로드 중" : `${slot.label} 이미지 업로드`} icon="cloud-upload-outline" tone="outline" disabled={mutationPending} onPress={() => handleUploadBannerImage(slot.key)} />
              </View>
              <Field value={bannerForm[field]} onChangeText={(value) => setBannerForm((current) => ({ ...current, [field]: value }))} placeholder={`${slot.label} 이미지 URL`} />
            </View>;
          })}
          </View>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {BANNER_IMAGE_SLOTS.map((slot) => <Pressable key={slot.key} accessibilityRole="button" accessibilityLabel={`${slot.label} 미리보기`} aria-pressed={previewSlot === slot.key} onPress={() => setPreviewSlot(slot.key)} style={[styles.previewTab, previewSlot === slot.key && { borderBottomColor: COLORS.primary }]}><Text style={{ color: previewSlot === slot.key ? COLORS.primary : COLORS.muted, fontSize: 12 }}>{slot.label}</Text></Pressable>)}
          </View>
          <View style={{ maxWidth: 340, width: "100%" }}><BannerPreview form={bannerForm} slot={previewSlot} index={previewBannerPosition - 1} total={previewBannerTotal} /></View>
        </Section>

        <Section title="노출 일정" hint="한국 시간 기준입니다. 비워둔 항목은 시간 제한 없이 적용됩니다.">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 24 }}>
            <AdminBannerSchedule label="노출 시작" value={bannerForm.starts_at} fallbackTime="00:00" onChange={(value) => setBannerForm((current) => ({ ...current, starts_at: value }))} />
            <AdminBannerSchedule label="노출 종료" value={bannerForm.ends_at} fallbackTime="23:59" onChange={(value) => setBannerForm((current) => ({ ...current, ends_at: value }))} />
          </View>
        </Section>

        <Section title="배너 선택 시 이동" hint="배너와 연결할 공지를 선택해주세요.">
          <AdminBannerPostPicker value={bannerForm.cta_href} onChange={(value) => setBannerForm((current) => ({ ...current, cta_href: value }))} boards={boards} />
        </Section>

        <Section title="표시 설정">
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 20 }}>
            <View style={{ gap: 8 }}><Text style={styles.label}>홈 표시 여부</Text><ActionButton label={bannerForm.is_active ? "홈에 표시" : "홈에서 숨김"} icon={bannerForm.is_active ? "eye-outline" : "eye-off-outline"} tone="outline" onPress={() => setBannerForm((current) => ({ ...current, is_active: !current.is_active }))} /></View>
          </View>
        </Section>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <ActionButton label={bannerSaving ? "저장 중" : editingBannerId ? "배너 저장" : "배너 등록"} icon="checkmark-outline" disabled={mutationPending} onPress={handleSaveBanner} />
          {editingBannerId ? <ActionButton label="편집 취소" tone="outline" disabled={editorPending} onPress={resetBannerForm} /> : null}
        </View>
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", flexWrap: "wrap", gap: 40, paddingBottom: 28, borderBottomWidth: 1, borderColor: COLORS.border },
  metric: { color: "#15171C", fontSize: 26, fontWeight: "600" },
  section: { gap: 20, paddingBottom: 28, borderBottomWidth: 1, borderColor: COLORS.border },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  sectionTitle: { fontSize: 15, color: "#15171C", fontWeight: "600" },
  editorTitle: { fontSize: 18, color: "#15171C", fontWeight: "600" },
  label: { color: COLORS.text, fontSize: 13, fontWeight: "500" },
  muted: { color: COLORS.muted, fontSize: 12, lineHeight: 18 },
  imageRow: { gap: 12, paddingBottom: 18, borderBottomWidth: 1, borderColor: COLORS.border },
  previewTab: { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 2, borderBottomColor: "transparent" },
});
