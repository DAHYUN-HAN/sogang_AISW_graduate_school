import { Redirect, useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";
import AdminPageFrame from "../../components/admin/AdminPageFrame";
import AdminPushPage from "../../components/admin/pages/AdminPushPage";
import { adminPushRecipientId } from "../../utils/adminNavigation";

export default function PushRoute() {
  const { recipientId } = useLocalSearchParams<{ recipientId?: string }>();
  if (Platform.OS !== "web") return <Redirect href="/admin" />;
  return <AdminPageFrame title="앱 푸시"><AdminPushPage recipientId={adminPushRecipientId(recipientId)} /></AdminPageFrame>;
}
