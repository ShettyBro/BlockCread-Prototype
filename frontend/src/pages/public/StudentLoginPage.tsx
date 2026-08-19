import { RoleLoginPage } from "../../components/RoleLoginPage";

export default function StudentLoginPage() {
  return (
    <RoleLoginPage
      roleLabel="Student"
      tagline="See your certificates and control who gets to view them."
      panelPath="/student"
      expectedRoles={["STUDENT"]}
    />
  );
}
