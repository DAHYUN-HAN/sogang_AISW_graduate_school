import { useState } from "react";

import { duesPayerApi } from "../../services/api";
import { useUserStore } from "../../stores/userStore";
import { useAdminAlert } from "../../utils/adminAlert";
import { DuesAdminButton, saveDuesWorkbook } from "./DuesAdminPrimitives";

export default function DuesImportExampleButton({ filename }: { filename: string }) {
  const alert = useAdminAlert();
  const [downloading, setDownloading] = useState(false);

  const download = async () => {
    const { sessionGeneration } = useUserStore.getState();
    setDownloading(true);
    try {
      const workbook = await duesPayerApi.downloadImportExample(sessionGeneration);
      if (useUserStore.getState().sessionGeneration === sessionGeneration) {
        saveDuesWorkbook(workbook, filename);
      }
    } catch {
      if (useUserStore.getState().sessionGeneration === sessionGeneration) {
        alert.alert("예제 다운로드 실패", "엑셀 예제를 다운로드하지 못했습니다. 다시 시도해 주세요.");
      }
    } finally {
      setDownloading(false);
    }
  };

  return (
    <DuesAdminButton
      icon="download-outline"
      label={downloading ? "예제 다운로드 중" : "업로드 예제 다운로드"}
      tone="outline"
      disabled={downloading}
      onPress={() => void download()}
    />
  );
}
