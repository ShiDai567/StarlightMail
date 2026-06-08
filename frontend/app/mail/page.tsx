import { Nebula } from "../components/Nebula"
import { StarField } from "../components/StarField"
import { Mailbox } from "../components/Mailbox"

export default function MailPage() {
  return (
    <div className="relative h-screen text-bone overflow-hidden">
      <Nebula />
      <StarField density={90} />
      <Mailbox />
    </div>
  )
}
