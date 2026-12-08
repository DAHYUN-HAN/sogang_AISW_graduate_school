import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ActivityIndicator, Switch, View } from "react-native";

import { adminApi } from "../../../services/api";
import type { AdminPushAudienceMember, AdminPushEvent, AdminPushManualRequest, AdminPushPolicy, AdminPushPolicyInput, ApiSuccess } from "../../../types";
import { PUSH_BODY_MAX, PUSH_EVENT_LABELS, PUSH_SELECTED_MAX, PUSH_TITLE_MAX, appendPushPolicyRecipient, createPushRequestId, isExplicitPushAudience, manualPushDraftKey, prepareManualPush, pushPolicyInput } from "../../../utils/adminPush";
import { apiErrorStatus } from "../../../utils/authValidation";
import { AppText as Text, AppTextInput as TextInput } from "../../AppTypography";
import { ActionButton, Chip, COLORS, Panel } from "../AdminControls";
import { pushAdminStyles as styles, PushAudiencePicker } from "../AdminPushControls";
import { PushHistoryDetail } from "../AdminPushHistory";

const policyKey = ["admin-push-policies"];
const eventOrder: readonly AdminPushEvent[] = ["mutual_aid_intake", "suggestion_intake", "mutual_aid_result", "suggestion_result"];

function policyAudienceLabel(policy: AdminPushPolicyInput) {
  if (policy.audience === "selected_admins") return `선택한 관리자 ${policy.recipient_ids.length}명`;
  if (policy.audience === "selected_members") return `선택한 회원 ${policy.recipient_ids.length}명`;
  return policy.audience === "author" ? "제출자" : "활성 관리자 전체";
}

const intakeAudiences = [
  ["active_admins", "활성 관리자 전체"],
  ["selected_admins", "선택한 관리자"],
  ["selected_members", "선택한 회원"],
] as const;

function PushPolicyEditor({ policy, recipient }: { policy: AdminPushPolicy; recipient?: AdminPushAudienceMember }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<AdminPushPolicyInput>();
  const [previousAdministratorIds, setPreviousAdministratorIds] = useState<number[]>();
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const stored = pushPolicyInput(policy);
  const form = draft ?? stored;
  const event = policy.event_type;
  const isIntake = event === "mutual_aid_intake" || event === "suggestion_intake";
  const selected = isExplicitPushAudience(form.audience);
  const dirty = form.enabled !== stored.enabled || form.audience !== stored.audience
    || (selected && (form.recipient_ids.length !== stored.recipient_ids.length || form.recipient_ids.some((id) => !stored.recipient_ids.includes(id))));
  const alreadyIncluded = Boolean(recipient && selected && form.recipient_ids.includes(recipient.id));
  const recipientLimitReached = selected && form.recipient_ids.length >= PUSH_SELECTED_MAX;

  const update = useMutation({
    mutationFn: (values: AdminPushPolicyInput) => adminApi.updatePushPolicy(event, values),
    onSuccess: ({ data }) => {
      client.setQueryData<ApiSuccess<AdminPushPolicy[]>>(policyKey, (previous) =>
        previous ? { ...previous, data: previous.data.map((item) => item.event_type === event ? data : item) } : previous);
      setDraft(undefined);
      setPreviousAdministratorIds(undefined);
      setMessage("정책을 저장했습니다.");
      void client.invalidateQueries({ queryKey: ["admin-audit-logs"] });
      void client.invalidateQueries({ queryKey: ["admin-push-history"] });
    },
    onError: (error) => {
      const status = apiErrorStatus(error);
      setConflict(status === 409);
      setMessage(status === 409
        ? "다른 관리자가 정책을 변경했습니다. 서버 정책을 불러온 뒤 다시 편집해 주세요."
        : status === 422 ? "현재 활성 계정과 수신 대상을 확인해 주세요." : "정책을 저장하지 못했습니다. 다시 시도해 주세요.");
    },
  });
  const edit = (changed: Partial<AdminPushPolicyInput>) => {
    if (form.audience === "selected_admins" && changed.audience && changed.audience !== form.audience) {
      setPreviousAdministratorIds(form.recipient_ids);
    }
    setMessage("");
    setDraft({ ...form, ...changed });
  };
  const changeAudience = (audience: (typeof intakeAudiences)[number][0]) => {
    if (audience === form.audience) return;
    if (audience === "selected_admins") {
      const previousIds = previousAdministratorIds ?? (stored.audience === "selected_admins" ? stored.recipient_ids : []);
      edit({ audience, recipient_ids: previousIds.filter((id) => form.recipient_ids.includes(id)) });
    } else {
      edit({ audience });
    }
  };
  const addRecipientToDraft = () => {
    if (!recipient) return;
    const next = appendPushPolicyRecipient(form, recipient.id);
    if (next) edit(next);
  };
  const reload = async () => {
    try {
      await client.refetchQueries({ queryKey: policyKey, exact: true }, { throwOnError: true });
      setDraft(undefined);
      setPreviousAdministratorIds(undefined);
      setConflict(false);
      setMessage("최신 정책을 불러왔습니다.");
    } catch {
      setMessage("정책을 다시 불러오지 못했습니다.");
    }
  };

  return (
    <Panel>
      <View style={styles.group}>
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <Text style={styles.heading}>{PUSH_EVENT_LABELS[event]}</Text>
          <View style={styles.row}>
            <Text>{form.enabled ? "사용" : "사용 안 함"}</Text>
            <Switch
              accessibilityLabel={`${PUSH_EVENT_LABELS[event]} 앱 푸시 사용`}
              value={form.enabled}
              disabled={update.isPending || conflict}
              onValueChange={(enabled) => edit({ enabled })}
            />
          </View>
        </View>
        {isIntake ? (
          <>
            {recipient && (
              <View style={styles.row}>
                <ActionButton label={`${PUSH_EVENT_LABELS[event]}에 추가`} tone="outline"
                  disabled={alreadyIncluded || recipientLimitReached || update.isPending || conflict} onPress={addRecipientToDraft} />
                {alreadyIncluded ? <Text style={styles.muted}>수신 대상에 포함됨</Text>
                  : recipientLimitReached && <Text style={styles.muted}>최대 {PUSH_SELECTED_MAX}명까지 선택할 수 있습니다.</Text>}
              </View>
            )}
            <View style={styles.row}>
              {intakeAudiences.map(([value, label]) => (
                <Chip key={value} label={label} active={form.audience === value}
                  onPress={update.isPending || conflict ? undefined : () => changeAudience(value)} />
              ))}
            </View>
            {selected && <PushAudiencePicker key={form.audience} kind={form.audience === "selected_members" ? "all" : "admins"}
              ids={form.recipient_ids} max={PUSH_SELECTED_MAX} namedRecipient={recipient} savedRecipients={policy.recipients}
              disabled={update.isPending || conflict} onChange={(recipient_ids) => edit({ recipient_ids })} />}
          </>
        ) : <Text style={styles.muted}>수신 대상은 제출자입니다.</Text>}
        {dirty && (
          <View style={{ gap: 4 }} accessibilityLiveRegion="polite">
            <Text style={styles.label}>변경 미리보기</Text>
            <Text style={styles.muted}>
              현재 {policyAudienceLabel(stored)} ({stored.enabled ? "사용" : "사용 안 함"}) → 저장 후 {policyAudienceLabel(form)} ({form.enabled ? "사용" : "사용 안 함"})
            </Text>
          </View>
        )}
        <View style={styles.row}>
          <ActionButton label="정책 저장" disabled={!dirty || update.isPending || conflict || (form.enabled && selected && !form.recipient_ids.length)} onPress={() =>
            update.mutate({ enabled: form.enabled, audience: form.audience, recipient_ids: selected ? form.recipient_ids : [], revision: form.revision })} />
          {conflict && <ActionButton label="서버 정책 불러오기" tone="outline" onPress={() => void reload()} />}
        </View>
        {!!message && <Text accessibilityRole="alert">{message}</Text>}
      </View>
    </Panel>
  );
}

function PushPolicies({ recipientId }: { recipientId?: number }) {
  const policies = useQuery({ queryKey: policyKey, queryFn: adminApi.getPushPolicies });
  const recipientQuery = useQuery({
    queryKey: ["admin-push-audience", "assignment", recipientId],
    queryFn: () => adminApi.getPushAudience({ kind: "all", recipient_id: recipientId, page: 1, size: 1 }),
    enabled: recipientId !== undefined,
  });
  const recipient = recipientQuery.data?.data.find((member) => member.id === recipientId);

  return (
    <View style={styles.group}>
      {recipientId !== undefined && (
        <Panel>
          <View style={styles.group}>
            <Text style={styles.heading}>수신 대상에 추가할 회원</Text>
            {recipient ? (
              <>
                <Text style={styles.label}>{recipient.nickname} · {recipient.username}</Text>
                <Text style={styles.muted}>접수 유형에 회원을 추가한 뒤 변경 미리보기를 확인하고 정책 저장을 눌러 주세요.</Text>
              </>
            ) : recipientQuery.isPending ? <ActivityIndicator accessibilityLabel="활성 회원 확인 중" />
              : recipientQuery.isError ? <ActionButton label="회원 정보 다시 확인" tone="outline" onPress={() => void recipientQuery.refetch()} />
              : <Text accessibilityRole="alert">활성 회원 정보를 확인할 수 없습니다.</Text>}
          </View>
        </Panel>
      )}
      <Text style={styles.muted}>정책은 앱 푸시에 적용됩니다. 수신자의 원우회 소식 알림 설정을 따릅니다.</Text>
      {policies.isPending && <ActivityIndicator accessibilityLabel="발송 정책 조회 중" />}
      {policies.isError && <ActionButton label="정책 조회 다시 시도" tone="outline" onPress={() => void policies.refetch()} />}
      {eventOrder.map((event) => {
        const policy = policies.data?.data.find((row) => row.event_type === event);
        return policy ? <PushPolicyEditor key={event} policy={policy} recipient={recipient} /> : null;
      })}
    </View>
  );
}

function ManualPush() {
  const client = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<AdminPushManualRequest["audience"]>("selected");
  const [ids, setIds] = useState<number[]>([]);
  const [knownNames, setKnownNames] = useState<Record<number, string>>({});
  const [preview, setPreview] = useState<AdminPushManualRequest>();
  const priorReviews = useRef(new Map<string, AdminPushManualRequest>());
  const [receipt, setReceipt] = useState<number>();
  const [errorMessage, setErrorMessage] = useState("");
  const input = prepareManualPush(title, body, audience, ids);
  const send = useMutation({
    mutationFn: adminApi.sendManualPush,
    onSuccess: ({ data }, submitted) => {
      setReceipt(data.id);
      priorReviews.current.delete(manualPushDraftKey(submitted));
      setPreview(undefined);
      setTitle("");
      setBody("");
      setIds([]);
      setKnownNames({});
      void client.invalidateQueries({ queryKey: ["admin-push-history"] });
      void client.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    },
    onError: (error) => {
      const status = apiErrorStatus(error);
      setErrorMessage(status === 422
        ? "현재 발송 대상과 내용을 확인해 주세요."
        : "요청 결과를 확인하지 못했습니다. 같은 미리보기에서 다시 시도하면 동일한 요청 번호를 사용합니다.");
    },
  });
  const edit = () => {
    setPreview(undefined);
    setErrorMessage("");
  };
  const openPreview = () => {
    if (!input) return;
    try {
      const signature = manualPushDraftKey(input);
      let request = priorReviews.current.get(signature);
      if (!request) {
        request = { ...input, request_id: createPushRequestId() };
        priorReviews.current.set(signature, request);
      }
      setPreview(request);
      setReceipt(undefined);
      setErrorMessage("");
    } catch {
      setErrorMessage("요청 번호를 만들지 못했습니다. 페이지를 다시 열어 주세요.");
    }
  };

  if (preview) {
    return (
      <Panel>
        <View style={styles.group}>
          <Text style={styles.heading}>단체 발송 미리보기</Text>
          <Text style={styles.muted}>공지사항 알림을 허용한 계정의 등록 기기가 발송 대상입니다.</Text>
          <Text style={styles.label}>{preview.audience === "all_active" ? "활성 회원 전체" : `선택한 활성 회원 ${preview.user_ids.length}명`}</Text>
          {preview.audience === "selected" && <Text>{preview.user_ids.map((id) => knownNames[id] || `회원 #${id}`).join(", ")}</Text>}
          <Text style={styles.heading}>{preview.title}</Text>
          <Text>{preview.body}</Text>
          {!!errorMessage && <Text accessibilityRole="alert" style={{ color: COLORS.error }}>{errorMessage}</Text>}
          <View style={styles.row}>
            <ActionButton label="편집으로 돌아가기" tone="outline" disabled={send.isPending} onPress={edit} />
            <ActionButton label={send.isPending ? "발송 요청 중" : "확인하고 발송"} disabled={send.isPending}
              onPress={() => { setErrorMessage(""); send.mutate(preview); }} />
          </View>
        </View>
      </Panel>
    );
  }

  return (
    <View style={styles.group}>
      {receipt !== undefined && (
        <>
          <Text accessibilityRole="alert">발송 요청을 접수했습니다.</Text>
          <PushHistoryDetail key={receipt} id={receipt} onClose={() => setReceipt(undefined)} />
        </>
      )}
      <Panel>
        <View style={styles.group}>
          <View style={styles.row}>
            <Chip label="활성 회원 전체" active={audience === "all_active"} onPress={() => setAudience("all_active")} />
            <Chip label="선택한 회원" active={audience === "selected"} onPress={() => setAudience("selected")} />
          </View>
          {audience === "selected" && <PushAudiencePicker kind="all" ids={ids} max={PUSH_SELECTED_MAX}
            onChange={(next, member) => {
              setIds(next);
              if (member) setKnownNames((previous) => ({ ...previous, [member.id]: member.nickname }));
            }} />}
          <Text style={styles.label}>제목 · 최대 {PUSH_TITLE_MAX}자</Text>
          <TextInput accessibilityLabel="앱 푸시 제목" style={styles.input} value={title} onChangeText={setTitle} />
          <Text style={styles.label}>본문 · 최대 {PUSH_BODY_MAX}자</Text>
          <TextInput accessibilityLabel="앱 푸시 본문" style={[styles.input, { minHeight: 100, textAlignVertical: "top" }]}
            multiline value={body} onChangeText={setBody} />
          <Text style={styles.muted}>{[...title.trim()].length}/{PUSH_TITLE_MAX} · {[...body.trim()].length}/{PUSH_BODY_MAX}</Text>
          <Text style={styles.muted}>공지사항 알림 설정에 따라 발송됩니다.</Text>
          {!!errorMessage && <Text accessibilityRole="alert" style={{ color: COLORS.error }}>{errorMessage}</Text>}
          <View style={styles.row}><ActionButton label="미리보기" disabled={!input} onPress={openPreview} /></View>
        </View>
      </Panel>
    </View>
  );
}

export default function AdminPushPage({ recipientId }: { recipientId?: number }) {
  const [tab, setTab] = useState<"policies" | "manual">("policies");
  const [manualOpened, setManualOpened] = useState(false);
  return (
    <View style={styles.group}>
      <View style={styles.row}>
        <Chip label="정책" active={tab === "policies"} onPress={() => setTab("policies")} />
        <Chip label="단체 발송" active={tab === "manual"} onPress={() => { setTab("manual"); setManualOpened(true); }} />
      </View>
      {tab === "policies" && <PushPolicies recipientId={recipientId} />}
      {manualOpened && <View style={{ display: tab === "manual" ? "flex" : "none" }}><ManualPush /></View>}
    </View>
  );
}
