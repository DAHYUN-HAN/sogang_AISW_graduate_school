import { Platform } from "react-native";

import AppWebFrame from "../../../../../components/AppWebFrame";
import PostDetailScreen from "../../../../(tabs)/(home,notices,community,participation,council)/board/post/[postId]";

export default function AdminPostDetailRoute() {
  if (Platform.OS !== "web") return <PostDetailScreen />;

  return (
    <AppWebFrame testID="admin-post-member-frame">
      <PostDetailScreen showActivityBankAccount />
    </AppWebFrame>
  );
}
