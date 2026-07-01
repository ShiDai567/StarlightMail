import { Nebula } from "../components/Nebula"
import { StarField } from "../components/StarField"
import { AdminDashboard } from "./AdminDashboard"

export default function AdminPage() {
  return (
    <div className="relative min-h-screen text-bone overflow-x-hidden">
      <Nebula />
      <StarField density={60} />
      <AdminDashboard />
    </div>
  )
}
