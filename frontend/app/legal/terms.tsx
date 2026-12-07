import LegalDocumentScreen from "../../components/LegalDocumentScreen";
import { useRegistrationOptionsQuery } from "../../hooks/useApi";
import {
  resolvePrivacyPolicyMetadata,
  TERMS_OF_SERVICE_SECTIONS,
} from "../../utils/privacyPolicy";

export default function TermsScreen() {
  const registrationOptionsQuery = useRegistrationOptionsQuery();
  const privacyPolicy = registrationOptionsQuery.data?.data.privacy_policy;
  const policyMetadata = resolvePrivacyPolicyMetadata(privacyPolicy?.body ? undefined : privacyPolicy);
  return (
    <LegalDocumentScreen
      title="이용약관"
      effectiveDate={policyMetadata.effectiveDate}
      version={policyMetadata.version}
      sections={TERMS_OF_SERVICE_SECTIONS}
    />
  );
}
