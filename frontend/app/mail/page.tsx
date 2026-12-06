import { Nebula } from "../components/Nebula"
import { StarField } from "../components/StarField"
import { Mailbox } from "../components/Mailbox"

export default function MailPage() {
  return (
    <div className="relative h-screen text-bone overflow-hidden">
      {/* 工具视图：星云限帧 + 星空静态化，把 GPU 让给写信与列表滚动 */}
      <Nebula fps={30} />
      <StarField density={60} twinkle={false} />
      <Suspense fallback={null}><Mailbox /></Suspense>
    </div>
  )
}
import { Suspense } from "react"
