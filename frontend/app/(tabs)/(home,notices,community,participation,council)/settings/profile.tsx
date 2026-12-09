import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../../../components/AppTypography";
import AppBar from "../../../../components/AppBar";
import { FIELD_ERROR_COLOR, FIELD_PLACEHOLDER_COLOR, FieldInput } from "../../../../components/FieldBorder";
import { useLoadErrorOverlay } from "../../../../components/NetworkErrorState";

import LoadingState from "../../../../components/LoadingState";
import MediaImage from "../../../../components/MediaImage";
import Toast from "../../../../components/Toast";
import { useToast } from "../../../../hooks/useToast";
import { registrationApi, userApi } from "../../../../services/api";
import { pickAndUploadImage } from "../../../../utils/mediaPicker";
import { apiErrorCode, phoneError } from "../../../../utils/authValidation";
import { buildProfileUpdatePayload } from "../../../../utils/profileUpdate";
import { TOAST_ERROR_MESSAGES, TOAST_SUCCESS_MESSAGES, queueToastForNextScreen } from "../../../../utils/toast";

import { DefaultAvatarIcon, FieldErrorIcon } from "../../../../components/icons";
import { backToMyPage } from "../../../../utils/tabNavigation";
import { BUTTON_TEXT } from "../../../../utils/buttonText";
import BusyOverlay from "../../../../components/BusyOverlay";
import SelectionSheet, { type SelectionOption } from "../../../../components/SelectionSheet";
import { BUTTON_HEIGHT } from "../../../../utils/buttonHeight";
const COLORS = {
  primary: "#2761FF",
  primary50: "#E6F1FB",
  text: "#15171C",
  muted: "#6B7280",
  subtle: "#A6ACB7",
  border: "#E1E4E9",
  bg: "#FFFFFF",
  danger: "#D64545", // 피그마 12/09: 빨강은 #D64545 하나
};

type FieldValues = {
  nickname: string;
  cohort: string;
  major: string;
  phone: string;
};

// 피그마 MyPage/ProfilePhotoSelect.
const PHOTO_OPTIONS: SelectionOption[] = [
  { key: "album", label: "앨범에서 사진 선택" },
  { key: "default", label: "기본 이미지 적용" },
];

export default function ProfileSettingsScreen() {
  const { toast, showToast, hideToast } = useToast();
  const queryClient = useQueryClient();
  const registrationOptionsQuery = useQuery({
    queryKey: ["registration-options"],
    queryFn: registrationApi.getOptions,
    staleTime: 60_000,
  });
  const profileQuery = useQuery({
    queryKey: ["me"],
    queryFn: userApi.getMe,
    refetchOnWindowFocus: false,
  });
  const majorOptions = registrationOptionsQuery.data?.data.majors ?? [];
  // 프로필·전공 목록을 받지 못하면(4xx 포함) 앱 전체 LoadError로 덮는다.
  useLoadErrorOverlay(profileQuery.error ?? registrationOptionsQuery.error, () => {
    if (profileQuery.isError) void profileQuery.refetch();
    if (registrationOptionsQuery.isError) void registrationOptionsQuery.refetch();
  });
  const [fields, setFields] = useState<FieldValues>({
    nickname: "",
    cohort: "",
    major: "",
    phone: "",
  });
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [profileImageMediaId, setProfileImageMediaId] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [fieldError, setFieldError] = useState("");
  // 연락처 칸 오류는 칸 바로 아래에 붙인다 (Figma EditProfile-Error-Empty / -InvalidFormat).
  const [phoneFieldError, setPhoneFieldError] = useState("");
  const [majorModalVisible, setMajorModalVisible] = useState(false);
  const [photoSheetVisible, setPhotoSheetVisible] = useState(false);

  useEffect(() => {
    const profile = profileQuery.data?.data;
    if (!profile) return;
    setFields({
      nickname: profile.nickname ?? "",
      cohort: profile.cohort ?? "",
      major: profile.major ?? "",
      phone: profile.phone ?? "",
    });
    setProfileImageUrl(profile.profile_image_url ?? null);
    setProfileImageMediaId(profile.profile_image_media_id ?? null);
  }, [profileQuery.data]);

  const selectProfileImage = async () => {
    try {
      setIsUploadingImage(true);
      const image = await pickAndUploadImage();
      if (image) {
        const profileImageReference = image.url?.trim();
        if (!profileImageReference) throw new Error("MEDIA_REFERENCE_MISSING");
        setProfileImageUrl(profileImageReference);
        setProfileImageMediaId(image.id);
      }
    } catch {
      showToast(TOAST_ERROR_MESSAGES.photoUpload);
    } finally {
      setIsUploadingImage(false);
    }
  };

  const save = async () => {
    const currentProfile = profileQuery.data?.data;
    if (!currentProfile) return;

    const updatePayload = buildProfileUpdatePayload(currentProfile, {
      major: fields.major,
      phone: fields.phone,
      profile_image_url: profileImageUrl,
    });
    if (
      "major" in updatePayload &&
      (!updatePayload.major || !majorOptions.some((option) => option.name === updatePayload.major))
    ) {
      setFieldError("관리자가 등록한 전공 중 하나를 선택해주세요.");
      return;
    }
    const changedPhone = "phone" in updatePayload ? updatePayload.phone ?? "" : "";
    const nextPhoneError = !fields.phone.trim()
      ? "연락처를 입력해주세요."
      : changedPhone
        ? phoneError(changedPhone.replace(/\D/g, ""))
        : null;
    if (nextPhoneError) {
      setPhoneFieldError(nextPhoneError);
      return;
    }
    try {
      setIsSubmitting(true);
      if (Object.keys(updatePayload).length > 0) {
        await userApi.updateMe(updatePayload);
        const refreshedProfile = await userApi.getMe();
        queryClient.setQueryData(["me"], refreshedProfile);
      }
      // 이 화면은 곧 사라지므로 성공 토스트는 돌아간 마이페이지가 띄운다.
      queueToastForNextScreen(TOAST_SUCCESS_MESSAGES.profileSaved, "success");
      backToMyPage();
    } catch (error) {
      setFieldError(
        apiErrorCode(error) === "VALIDATION_ERROR"
          ? "현재 선택할 수 있는 전공을 다시 선택해주세요."
          : "입력한 정보를 확인해주세요."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasProfileImage = Boolean(profileImageMediaId || profileImageUrl);
  const cohortLabel = fields.cohort
    ? fields.cohort.endsWith("기")
      ? fields.cohort
      : `${fields.cohort}기`
    : "-";
  const saveDisabled = isSubmitting || isUploadingImage;

  return (
    <View style={styles.screen}>
      <AppBar title="프로필 수정" onBack={backToMyPage} />

      {profileQuery.isLoading ? (
        <LoadingState />
      ) : profileQuery.isError ? null : (
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroller} contentContainerStyle={styles.content}>
        <View style={styles.avatarSection}>
          <Pressable disabled={isUploadingImage} onPress={() => setPhotoSheetVisible(true)} style={styles.avatarButton}>
            {hasProfileImage ? (
              <MediaImage media={{ id: profileImageMediaId, url: profileImageUrl }} style={styles.avatarImage} />
            ) : (
              <DefaultAvatarIcon size={80} />
            )}
            <View style={styles.cameraBadge}>
              <Ionicons name="camera" size={12} color="#FFFFFF" />
            </View>
          </Pressable>
        </View>

        <View style={styles.form}>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>이름</Text>
            <View style={styles.lockedInput}>
              <Text style={styles.lockedInputText}>{fields.nickname || "-"}</Text>
              <Ionicons name="lock-closed-outline" size={15} color={COLORS.subtle} />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>기수</Text>
            <View style={styles.lockedInput}>
              <Text style={styles.lockedInputText}>{cohortLabel}</Text>
              <Ionicons name="lock-closed-outline" size={15} color={COLORS.subtle} />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>전공</Text>
            <Pressable
              accessibilityRole="button"
              disabled={registrationOptionsQuery.isLoading || majorOptions.length === 0}
              onPress={() => setMajorModalVisible(true)}
              style={styles.selectInput}
            >
              <Text style={[styles.selectInputText, !fields.major ? styles.selectPlaceholder : null]}>
                {fields.major || "전공 선택"}
              </Text>
              <Ionicons name="chevron-down" size={18} color={COLORS.subtle} />
            </Pressable>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>연락처</Text>
            <FieldInput
              hasError={Boolean(phoneFieldError)}
              keyboardType="phone-pad"
              maxLength={11}
              onChangeText={(next) => {
                setFields((current) => ({ ...current, phone: next.replace(/\D/g, "").slice(0, 11) }));
                setFieldError("");
                setPhoneFieldError("");
              }}
              placeholder="휴대폰 번호를 입력해주세요"
              placeholderTextColor={FIELD_PLACEHOLDER_COLOR}
              style={styles.input}
              value={fields.phone}
            />
            {phoneFieldError ? (
              <View style={styles.fieldErrorRow}>
                <FieldErrorIcon size={14} color={FIELD_ERROR_COLOR} />
                <Text style={styles.fieldErrorText}>{phoneFieldError}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {fieldError ? <Text style={styles.errorText}>{fieldError}</Text> : null}

        <Pressable disabled={saveDisabled} onPress={save} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>완료</Text>
        </Pressable>
        </ScrollView>
      )}

      <SelectionSheet
        visible={majorModalVisible}
        title="전공 선택"
        options={majorOptions.map((option) => ({ key: option.name, label: option.name }))}
        loading={registrationOptionsQuery.isLoading}
        selectedKey={fields.major}
        onClose={() => setMajorModalVisible(false)}
        onSelect={(option) => {
          setFields((current) => ({ ...current, major: option.key }));
          setFieldError("");
          setMajorModalVisible(false);
        }}
      />

      <SelectionSheet
        visible={photoSheetVisible}
        title="프로필 사진 변경"
        options={PHOTO_OPTIONS}
        onClose={() => setPhotoSheetVisible(false)}
        onSelect={(option) => {
          setPhotoSheetVisible(false);
          if (option.key === "album") {
            void selectProfileImage();
            return;
          }
          setProfileImageUrl(null);
          setProfileImageMediaId(null);
        }}
      />
      <BusyOverlay busy={isSubmitting || isUploadingImage} />
      <Toast toast={toast} onHide={hideToast} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroller: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 42,
  },
  avatarSection: {
    alignItems: "center",
    paddingTop: 16,
    paddingBottom: 24,
  },
  avatarButton: {
    width: 80,
    height: 80,
  },
  avatar: {
    width: 80,
    height: 80,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 40,
    backgroundColor: COLORS.primary50,
  },
  avatarImage: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.primary50,
  },
  avatarText: {
    color: COLORS.primary,
    fontSize: 28,
    fontWeight: "500",
  },
  cameraBadge: {
    position: "absolute",
    right: 4,
    bottom: 4,
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  errorText: { color: COLORS.danger, fontSize: 12, fontWeight: "800", marginTop: 10 },
  form: {
    gap: 14,
  },
  fieldGroup: {
    gap: 6,
  },
  // Figma EditProfile-Error: 칸 아래 6(fieldGroup gap)에 아이콘 14 + 간격 4 + 문구 Regular 12/14
  fieldErrorRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
  },
  fieldErrorText: {
    flexShrink: 1,
    color: FIELD_ERROR_COLOR,
    fontSize: 12,
    fontWeight: "400",
    lineHeight: 14,
  },
  fieldLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "500",
  },
  input: {
    minHeight: 44,
    // 테두리는 FieldBorder 공통 원칙을 따른다.
    borderRadius: 8,
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "400",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  lockedInput: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 8,
    backgroundColor: "#F7F8FA",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  lockedInputText: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: "400",
  },
  selectInput: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 0.5,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  selectInputText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "400",
  },
  selectPlaceholder: {
    color: COLORS.subtle,
  },
  primaryButton: {
    height: BUTTON_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    marginTop: 12,
  },
  primaryButtonText: {
    ...BUTTON_TEXT,
    color: "#FFFFFF",
    fontWeight: "500",
  },
});
