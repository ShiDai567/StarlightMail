const contact = "editor@nocturne.journal"

export const membershipContact = `mailto:${contact}?subject=${encodeURIComponent("StarlightMail 入会申请")}`
export const recoveryContact = `mailto:${contact}?subject=${encodeURIComponent("StarlightMail 账号恢复")}`

export function loginHref(destination: string) {
  return `/auth/login?${new URLSearchParams({ redirect: destination })}`
}

export function safeReturnPath(destination: string | null): string {
  if (!destination?.startsWith("/") || destination.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(destination)) return "/mail"
  const url = new URL(destination, "https://starlight.invalid")
  if (url.origin !== "https://starlight.invalid" || url.pathname.startsWith("/auth/")) return "/mail"
  return `${url.pathname}${url.search}${url.hash}`
}
