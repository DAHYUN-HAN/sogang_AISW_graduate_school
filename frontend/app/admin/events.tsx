import AdminPageFrame from "../../components/admin/AdminPageFrame";
import { useAdminWorkspace } from "../../components/admin/AdminWorkspace";

export default function EventsRoute() {
  const { renderCalendarContent } = useAdminWorkspace();
  return (
    <AdminPageFrame title="일정">
      {renderCalendarContent()}
    </AdminPageFrame>
  );
}
