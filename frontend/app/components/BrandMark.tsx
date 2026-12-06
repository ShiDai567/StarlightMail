import Image from "next/image"
import mark from "../icon.svg"

export function BrandMark() {
  return (
    <span className="relative size-6 shrink-0">
      <span className="absolute inset-0 rounded-full bg-starlight/20 blur-md transition-colors duration-700 group-hover:bg-starlight/40" />
      <Image src={mark} alt="" width={24} height={24} className="relative" loading="eager" />
    </span>
  )
}
