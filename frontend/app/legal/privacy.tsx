import { ActivityIndicator } from "react-native";

import LegalDocumentScreen from "../../components/LegalDocumentScreen";
import { LoadErrorState, useLoadErrorOverlay } from "../../components/NetworkErrorState";
import { useMeQuery, useRegistrationOptionsQuery } from "../../hooks/useApi";
import { useUserStore } from "../../stores/userStore";
import { createPrivacyConsentScreenDocument } from "../../utils/privacyPolicy";

export default function PrivacyScreen() {
  const { data } = useMeQuery();
  const isAuthenticated = useUserStore((state) => state.isAuthenticated);
  const options = useRegistrationOptionsQuery();
  const retry = () => void options.refetch();
  useLoadErrorOverlay(options.error, retry);

  const policy = options.isError ? undefined : options.data?.data.privacy_policy;
  const member = isAuthenticated ? data?.data : undefined;
  const consentDate = policy && member?.privacy_policy_version === policy.version
    ? member.privacy_consented_at
    : undefined;
  const document = createPrivacyConsentScreenDocument(consentDate, policy?.body);

  if (policy) return <LegalDocumentScreen {...document} />;
  const footer = options.isError
    ? <LoadErrorState onRetry={retry} retrying={options.isFetching} />
    : <ActivityIndicator accessibilityLabel="개인정보 처리방침 불러오는 중" />;
  return <LegalDocumentScreen title={document.title} sections={[]} footer={footer} />;
}
