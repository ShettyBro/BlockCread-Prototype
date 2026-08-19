import { RoleLoginPage } from "../../components/RoleLoginPage";
import { DesktopOnlyGate } from "../../components/DesktopOnlyGate";

export default function InstitutionLoginPage() {
  return (
    <DesktopOnlyGate>
      <RoleLoginPage
        roleLabel="Institution"
        tagline="For institution admins, academic staff, and placement officers."
        panelPath="/institution"
        expectedRoles={["INSTITUTION_ADMIN", "ACADEMIC_MANAGER", "PLACEMENT_OFFICER"]}
      />
    </DesktopOnlyGate>
  );
}
