import { ActivityIndicator, Platform, View } from "react-native";
import { AppText as Text } from "../../../components/AppTypography";
import { ActionButton, COLORS, Field, MajorOptionEditor, Panel } from "../AdminControls";
import AdminPrivacyPolicyPanel from "../AdminPrivacyPolicyPanel";
import { useAdminWorkspace } from "../AdminWorkspace";
import { MajorOrderControls } from "../MajorOrderControls";

import AdminColumns from "../AdminColumns";
import AdminRegistrationWebPage from "./AdminRegistrationWebPage";

export default function AdminRegistrationPage() {
  return Platform.OS === "web" ? <AdminRegistrationWebPage /> : <AdminRegistrationNativePage />;
}

function AdminRegistrationNativePage() {
  const {
    adminMajors, adminMajorsQuery, handleCreateMajor, handleMoveMajor, handleSaveMajor, majorSavePending,
    newMajorName, setNewMajorName,
  } = useAdminWorkspace();
  return (<View style={{ gap: 20 }}><AdminColumns><Panel>
    <AdminPrivacyPolicyPanel />
  </Panel>
    <Panel>
      <View style={{ gap: 10 }}>
        <Text style={{ color: COLORS.primary900, fontSize: 18, fontWeight: "600" }}>전공 추가</Text>
        <Text style={{ color: COLORS.muted, lineHeight: 20 }}>
          활성 전공만 회원가입 선택 목록에 노출됩니다. 기존 회원이 사용 중인 전공은 비활성화해도 기록이 유지됩니다.
        </Text>
        <Field value={newMajorName} onChangeText={setNewMajorName} placeholder="전공명" />
        <ActionButton icon="add-outline" label="전공 추가" disabled={majorSavePending} onPress={() => void handleCreateMajor()} />
      </View>
    </Panel></AdminColumns>{adminMajorsQuery.isLoading ? <ActivityIndicator /> : null}
    {adminMajorsQuery.isError ? (
      <Panel><Text style={{ color: COLORS.error, fontWeight: "600" }}>가입 설정을 불러오지 못했습니다.</Text></Panel>
    ) : null}<AdminColumns>{adminMajors.map((item, index) => (
      <MajorOptionEditor
        key={item.id}
        item={item}
        onSave={handleSaveMajor}
        saving={majorSavePending}
        orderControls={(
          <MajorOrderControls
            name={item.name}
            position={index + 1}
            count={adminMajors.length}
            pending={majorSavePending}
            onMove={step => void handleMoveMajor(item.id, step)}
          />
        )}
      />
    ))}</AdminColumns></View>);
}
