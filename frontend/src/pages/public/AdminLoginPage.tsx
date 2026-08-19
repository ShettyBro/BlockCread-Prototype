import { RoleLoginPage } from "../../components/RoleLoginPage";

export default function AdminLoginPage() {
  return (
    <RoleLoginPage
      roleLabel="Admin"
      tagline="Platform administration — internal use only."
      panelPath="/admin"
      expectedRoles={["SUPER_ADMIN"]}
    />
  );
}
