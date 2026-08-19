import { RoleLoginPage } from "../../components/RoleLoginPage";
import { DesktopOnlyGate } from "../../components/DesktopOnlyGate";

export default function RecruiterLoginPage() {
  return (
    <DesktopOnlyGate>
      <RoleLoginPage
        roleLabel="Recruiter"
        tagline="Find eligible candidates and confirm their certificates."
        panelPath="/recruiter"
        expectedRoles={["RECRUITER"]}
      />
    </DesktopOnlyGate>
  );
}
