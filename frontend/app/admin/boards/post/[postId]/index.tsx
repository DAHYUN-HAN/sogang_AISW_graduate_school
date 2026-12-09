import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";

import AppWebFrame from "../../../../../components/AppWebFrame";
import AdminPostRouteState from "../../../../../components/admin/AdminPostRouteState";
import { postApi } from "../../../../../services/api";
import PostDetailScreen from "../../../../(tabs)/(home,notices,community,participation,council)/board/post/[postId]";

export default function AdminPostDetailRoute() {
  const { postId } = useLocalSearchParams<{ postId: string }>();
  const id = Number(postId);
  const validPostId = Number.isSafeInteger(id) && id > 0;
  const preview = useQuery({
    queryKey: ["admin-posts", "preview", id],
    queryFn: () => postApi.getAdminPosts({ post_id: id, page: 1, size: 1 }),
    enabled: Platform.OS === "web" && validPostId,
    retry: false,
    refetchOnMount: "always",
  });

  if (Platform.OS !== "web") return <PostDetailScreen />;

  const retry = () => { if (validPostId) void preview.refetch(); };
  if (validPostId && (preview.isPending || (preview.isFetching && !preview.isFetchedAfterMount))) {
    return <AdminPostRouteState loading onRetry={retry} />;
  }
  if (!validPostId || preview.isError || !preview.data?.data.some((item) => item.id === id)) {
    return <AdminPostRouteState onRetry={retry} />;
  }

  return (
    <AppWebFrame testID="admin-post-member-frame">
      <PostDetailScreen showActivityBankAccount />
    </AppWebFrame>
  );
}
