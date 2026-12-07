import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useContext, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../components/AppTypography";
import { FIELD_ERROR_COLOR, FieldInput } from "../../components/FieldBorder";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { authApi } from "../../services/api";
import { useUserStore } from "../../stores/userStore";
import MigrationNoticeModal from "../../components/MigrationNoticeModal";
import SchoolEmailInput from "../../components/SchoolEmailInput";
import { composeSchoolEmail, emailIdError } from "../../utils/authValidation";
import { dismissMigrationNoticeForNow, hideMigrationNoticeForever, isMigrationNoticeHidden } from "../../utils/migrationNotice";
import { BUTTON_TEXT } from "../../utils/buttonText";
import { PostLinkContinuationContext, readSharedPostId } from "../../utils/postLinkContinuation";
import BusyOverlay from "../../components/BusyOverlay";
import { BUTTON_HEIGHT } from "../../utils/buttonHeight";

const COLORS = {
  primary: "#2761FF", // primary/500
  text: "#15171C", // gray/900 (Figma)
  muted: "#6B7280", // gray/600
  subtle: "#A6ACB7", // placeholder
  danger: FIELD_ERROR_COLOR,
  bg: "#FFFFFF",
};

type LoginErrors = {
  email?: string;
  password?: string;
  form?: string;
};

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const [emailId, setEmailId] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<LoginErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const setSession = useUserStore((state) => state.setSession);
  const { sharedPostId } = useLocalSearchParams<{ sharedPostId?: string | string[] }>();
  const pendingLogin = useContext(PostLinkContinuationContext);
  // 구버전 앱 사용자는 로그인이 안 된다. 게스트가 닿는 화면이 여기뿐이라 여기서 알린다.
  const [migrationNoticeVisible, setMigrationNoticeVisible] = useState(false);

  useEffect(() => {
    let active = true;
    void isMigrationNoticeHidden().then((hidden) => {
      if (active && !hidden) setMigrationNoticeVisible(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async () => {
    if (isSubmitting) return;
    const nextEmailError = emailIdError(emailId);
    const nextPasswordError = password ? undefined : "비밀번호를 입력해주세요.";
    if (nextEmailError || nextPasswordError) {
      setErrors({ email: nextEmailError ?? undefined, password: nextPasswordError });
      return;
    }

    try {
      setIsSubmitting(true);
      setErrors({});
      const response = await authApi.login({ email: composeSchoolEmail(emailId), password });
      if (pendingLogin) {
        pendingLogin.current = {
          postId: readSharedPostId(sharedPostId),
          sessionGeneration: useUserStore.getState().sessionGeneration + 1,
        };
      }
      setSession(response.data);
    } catch {
      setErrors({ form: "이메일 또는 비밀번호가 일치하지 않아요." });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.appBar, { paddingTop: Math.max(insets.top, 18) }]}>
        {/* Figma TopBar: 좌우 모두 아이콘 없는 22x22 자리다. 제목만 가운데 남는다. */}
        <View style={styles.iconButton} />
        <Text style={styles.appBarTitle}>로그인</Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView style={styles.scroller} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.field}>
          <Text style={styles.label}>이메일</Text>
          <SchoolEmailInput
            value={emailId}
            onChangeText={(value) => {
              setEmailId(value);
              setErrors((current) => ({ ...current, email: undefined, form: undefined }));
            }}
            hasError={Boolean(errors.email || errors.form)}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>비밀번호</Text>
          <FieldInput
            hasError={Boolean(errors.password || errors.form)}
            onChangeText={(value) => {
              setPassword(value);
              setErrors((current) => ({ ...current, password: undefined, form: undefined }));
            }}
            onSubmitEditing={() => void handleLogin()}
            placeholder="비밀번호"
            placeholderTextColor={COLORS.subtle}
            returnKeyType="go"
            secureTextEntry
            style={styles.input}
            submitBehavior="submit"
            value={password}
          />
        </View>

        {errors.form || errors.email || errors.password ? (
          <View style={styles.errorRow}>
            <Ionicons name="alert-circle-outline" size={14} color={COLORS.danger} />
            <Text style={styles.errorText}>{errors.form ?? errors.email ?? errors.password}</Text>
          </View>
        ) : null}

        <Pressable disabled={isSubmitting} onPress={handleLogin} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>로그인</Text>
        </Pressable>

        <View style={styles.links}>
          <Pressable onPress={() => router.push("/auth/register")}>
            <Text style={styles.linkText}>회원가입</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/auth/password-reset")}>
            <Text style={styles.linkText}>비밀번호 찾기</Text>
          </Pressable>
        </View>
      </ScrollView>

      <BusyOverlay busy={isSubmitting} />

      <MigrationNoticeModal
        visible={migrationNoticeVisible}
        onClose={() => {
          dismissMigrationNoticeForNow();
          setMigrationNoticeVisible(false);
        }}
        onRegister={() => {
          dismissMigrationNoticeForNow();
          setMigrationNoticeVisible(false);
          router.push("/auth/register");
        }}
        onHideForever={() => {
          void hideMigrationNoticeForever();
          setMigrationNoticeVisible(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  appBar: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.bg,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  iconButton: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  appBarTitle: {
    color: COLORS.text,
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "500", // Figma: Inter Medium
  },
  scroller: { flex: 1 },
  content: {
    gap: 20, // Figma body gap
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 24,
  },
  field: {
    gap: 6, // Figma label→input gap
  },
  label: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 22, // Figma Login: 라벨 22h
    fontWeight: "500", // Figma: Inter Medium
  },
  input: {
    height: 48,
    borderRadius: 8,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "400", // Figma: Inter Regular
    paddingHorizontal: 16,
  },
  primaryButton: {
    height: BUTTON_HEIGHT,
    outlineStyle: "none" as never,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: COLORS.primary,
  },
  // Figma Login-Error: 칸 아래 14에 오류 문구, 그 아래 28에 로그인 버튼 (본문 gap 20 기준)
  errorRow: {
    flexDirection: "row",
    alignItems: "flex-start", // 좁은 화면에서 두 줄이 돼도 아이콘은 첫 줄 옆
    gap: 4,
    marginTop: -6,
    marginBottom: 7,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 12,
    lineHeight: 14,
    fontWeight: "400", // Figma 에러행: Regular 12/14
  },
  primaryButtonText: {
    ...BUTTON_TEXT,
    color: "#FFFFFF",
    fontWeight: "500", // Figma: Inter Medium
  },
  links: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  linkText: {
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 22, // Figma Login: 링크 22h
    fontWeight: "500", // Figma: Inter Medium
  },
});
