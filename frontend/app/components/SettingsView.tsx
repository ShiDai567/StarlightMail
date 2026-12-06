"use client"

import { useEffect, useRef, useState } from "react"
import { motion, useReducedMotion } from "motion/react"
import {
  X,
  Camera,
  Warning,
  ArrowsClockwise,
  SignOut,
  Key,
  User,
  Eye,
  EyeSlash,
} from "@phosphor-icons/react"
import { authApi } from "@/lib/mailApi"
import { ApiError, mediaUrl } from "@/lib/api"

interface Props {
  onClose: () => void
  onLogout: () => void
  onProfileUpdate?: (data: { avatar_url: string; nickname: string }) => void
}

interface Profile {
  email: string
  nickname: string
  avatar_url: string
  status: string
  is_activated: boolean
  created_at: string | null
}

export function SettingsView({ onClose, onLogout, onProfileUpdate }: Props) {
  const reduce = useReducedMotion()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // 昵称编辑
  const [nickname, setNickname] = useState("")
  const [nicknameSaving, setNicknameSaving] = useState(false)
  const [nicknameSaved, setNicknameSaved] = useState(false)

  // 头像上传
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 密码修改
  const [oldPwd, setOldPwd] = useState("")
  const [newPwd, setNewPwd] = useState("")
  const [newPwdConfirm, setNewPwdConfirm] = useState("")
  const [pwdSaving, setPwdSaving] = useState(false)
  const [pwdSaved, setPwdSaved] = useState(false)
  const [pwdError, setPwdError] = useState<string | null>(null)
  const [showPwdOld, setShowPwdOld] = useState(false)
  const [showPwdNew, setShowPwdNew] = useState(false)
  const [showPwdConfirm, setShowPwdConfirm] = useState(false)
  const [logoutConfirm, setLogoutConfirm] = useState(false)

  const [profileRetry, setProfileRetry] = useState(0)
  const [nicknameError, setNicknameError] = useState<string | null>(null)

  // 加载 profile
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    ;(async () => {
      try {
        const p = await authApi.getProfile()
        if (!cancelled) {
          setProfile(p)
          setNickname(p.nickname)
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof ApiError ? e.message : "加载失败")
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [profileRetry])

  // 保存昵称
  const saveNickname = async () => {
    if (nicknameSaving) return
    setError(null)
    setNicknameSaving(true)
    setNicknameSaved(false)
    setNicknameError(null)
    try {
      const response = await authApi.updateProfile({ nickname: nickname.trim() })
      setProfile((current) => current ? { ...current, nickname: response.nickname, display_name: response.display_name } : current)
      setNickname(response.nickname)
      setNicknameSaved(true)
      onProfileUpdate?.({ avatar_url: profile?.avatar_url ?? "", nickname: response.nickname })
      setTimeout(() => setNicknameSaved(false), 2000)
    } catch (e) {
      setNicknameError(e instanceof ApiError ? e.message : "保存昵称失败")
    } finally {
      setNicknameSaving(false)
    }
  }

  // 上传头像
  const handleAvatarUpload = async (file: File) => {
    if (uploading) return
    setUploading(true)
    setError(null)
    try {
      const res = await authApi.uploadAvatar(file)
      setProfile((p) => (p ? { ...p, avatar_url: res.avatar_url } : p))
      onProfileUpdate?.({ avatar_url: res.avatar_url, nickname: profile?.nickname ?? "" })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "上传失败")
    } finally {
      setUploading(false)
    }
  }

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleAvatarUpload(file)
    e.target.value = ""
  }

  // 修改密码
  const changePassword = async () => {
    if (pwdSaving) return
    setPwdError(null)
    if (!oldPwd || !newPwd) {
      setPwdError("请填写当前密码和新密码")
      return
    }
    if (newPwd.length < 8) {
      setPwdError("新密码长度至少 8 位")
      return
    }
    if (newPwd !== newPwdConfirm) {
      setPwdError("两次输入的新密码不一致")
      return
    }
    setPwdSaving(true)
    setPwdSaved(false)
    try {
      await authApi.changePassword({ old_password: oldPwd, new_password: newPwd })
      setPwdSaved(true)
      setOldPwd("")
      setNewPwd("")
      setNewPwdConfirm("")
      setTimeout(() => setPwdSaved(false), 2000)
    } catch (e) {
      setPwdError(e instanceof ApiError ? e.message : "修改失败")
    } finally {
      setPwdSaving(false)
    }
  }

  // 退出登录
  const handleLogout = () => {
    onLogout()
  }

  const initials = (() => {
    const name = profile?.nickname || profile?.email || "?"
    const cleaned = name.replace(/[「」『』《》（）()<>"']/g, "").trim()
    if (!cleaned) return "?"
    if (/[一-龥]/.test(cleaned)) {
      return (cleaned[0] + (cleaned.length > 1 ? cleaned[cleaned.length - 1] : "")).toUpperCase()
    }
    const parts = cleaned.split(/\s+/).filter(Boolean)
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  })()

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="relative z-10 h-full flex flex-col"
    >
      {/* 固定工具栏 */}
      <div className="flex-shrink-0 flex items-center justify-between px-8 md:px-12 lg:px-16 py-5 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 text-[12.5px] text-bone/55 hover:text-bone transition-colors duration-500"
        >
          <span className="w-7 h-7 rounded-full border border-white/[0.06] bg-white/[0.02] flex items-center justify-center">
            <X size={12} weight="bold" />
          </span>
          <span>返回</span>
        </button>
        <span className="text-mono-cosmic text-bone/30 text-[12px]">账户设置</span>
      </div>

      {/* 可滚动内容区 */}
      <div className="flex-1 overflow-y-auto px-8 md:px-12 lg:px-16 py-10 max-w-[640px] mx-auto w-full">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <ArrowsClockwise size={18} weight="light" className="text-starlight animate-spin" />
          </div>
        ) : error && !profile ? (
          <div className="flex flex-col gap-4 items-center justify-center py-20 text-bone/65 text-[13px]">
            <p role="alert">{error}</p>
            <button className="text-starlight underline" onClick={() => setProfileRetry((value) => value + 1)}>重试加载资料</button>
          </div>
        ) : (
          <div className="space-y-12">
            {/* ── 头像区 ── */}
            <section>
              <div className="flex items-center gap-6">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="relative group w-20 h-20 rounded-full overflow-hidden border border-white/[0.08] flex-shrink-0"
                >
                  {profile?.avatar_url ? (
                    <img
                      src={mediaUrl(profile.avatar_url)}
                      alt="头像"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#1a1428] via-[#0F0F22] to-[#0A0A1A]">
                      <span className="text-display italic font-light text-bone/70 text-xl">
                        {initials}
                      </span>
                    </div>
                  )}
                  <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                    {uploading ? (
                      <ArrowsClockwise size={18} weight="light" className="text-bone animate-spin" />
                    ) : (
                      <Camera size={18} weight="light" className="text-bone" />
                    )}
                  </span>
                </button>
                <div>
                  <div className="text-[14px] text-bone/80 mb-1">
                    {profile?.nickname || profile?.email}
                  </div>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="text-[12px] text-starlight/70 hover:text-starlight transition-colors duration-500"
                  >
                    {uploading ? "上传中..." : "更换头像"}
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={onFileChange}
                  className="hidden"
                />
              </div>
            </section>

            <div className="editorial-divider" />

            {/* ── 昵称区 ── */}
            <section>
              <SectionTitle icon={<User size={15} weight="light" />} title="昵称" />
              <div className="mt-4 space-y-4">
                <div className="flex items-baseline gap-6 border-b border-white/[0.04] pb-2 focus-within:border-starlight/30 transition-colors duration-500">
                  <span className="text-mono-cosmic text-bone/35 w-16 flex-shrink-0 text-[12px]">
                    昵称
                  </span>
                  <input
                    id="settings-nickname"
                    type="text"
                    value={nickname}
                    disabled={nicknameSaving}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="设置你的昵称"
                    maxLength={64}
                    className="flex-1 bg-transparent text-[14px] text-bone placeholder:text-bone/25 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={saveNickname}
                    disabled={nicknameSaving}
                    className="inline-flex items-center gap-2 h-8 px-4 rounded-full bg-bone text-void text-[12px] font-medium tracking-wide transition-all duration-300 hover:brightness-110 active:scale-[0.97] disabled:opacity-40"
                  >
                    {nicknameSaving ? (
                      <ArrowsClockwise size={12} weight="light" className="animate-spin" />
                    ) : null}
                    <span>{nicknameSaving ? "保存中..." : "保存"}</span>
                  </button>
                  {nicknameSaved && (
                    <span className="text-[12px] text-starlight/70">已保存</span>
                  )}
                </div>
                {nicknameError && <p role="alert" className="text-[12px] text-starlight">{nicknameError}</p>}
              </div>
            </section>

            <div className="editorial-divider" />

            {/* ── 修改密码区 ── */}
            <section>
              <SectionTitle icon={<Key size={15} weight="light" />} title="修改密码" />
              <div className="mt-4 space-y-4">
                <FieldInput
                  label="当前密码"
                  type={showPwdOld ? "text" : "password"}
                  value={oldPwd}
                  onChange={setOldPwd}
                  placeholder="输入当前密码"
                  fieldId="settings-old-pwd"
                  onToggleVisibility={() => setShowPwdOld((v) => !v)}
                  showPassword={showPwdOld}
                />
                <FieldInput
                  label="新密码"
                  type={showPwdNew ? "text" : "password"}
                  value={newPwd}
                  onChange={setNewPwd}
                  placeholder="至少 8 位"
                  fieldId="settings-new-pwd"
                  onToggleVisibility={() => setShowPwdNew((v) => !v)}
                  showPassword={showPwdNew}
                />
                <StrengthMeter score={scoreStrength(newPwd)} />
                <FieldInput
                  label="确认密码"
                  type={showPwdConfirm ? "text" : "password"}
                  value={newPwdConfirm}
                  onChange={setNewPwdConfirm}
                  placeholder="再次输入新密码"
                  fieldId="settings-confirm-pwd"
                  onToggleVisibility={() => setShowPwdConfirm((v) => !v)}
                  showPassword={showPwdConfirm}
                />
                {pwdError && (
                  <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl border border-starlight/25 bg-starlight/[0.05]">
                    <Warning size={13} weight="light" className="text-starlight flex-shrink-0 mt-0.5" />
                    <span className="text-[12.5px] text-bone/75 leading-[1.6] font-light">{pwdError}</span>
                  </div>
                )}
                <div className="flex items-center gap-3">
                  <button
                    onClick={changePassword}
                    disabled={pwdSaving}
                    className="inline-flex items-center gap-2 h-8 px-4 rounded-full bg-bone text-void text-[12px] font-medium tracking-wide transition-all duration-300 hover:brightness-110 active:scale-[0.97] disabled:opacity-40"
                  >
                    {pwdSaving ? (
                      <ArrowsClockwise size={12} weight="light" className="animate-spin" />
                    ) : null}
                    <span>{pwdSaving ? "修改中..." : "修改密码"}</span>
                  </button>
                  {pwdSaved && (
                    <span className="text-[12px] text-starlight/70">密码已修改</span>
                  )}
                </div>
              </div>
            </section>

            <div className="editorial-divider" />

            {/* ── 账号信息 ── */}
            <section>
              <SectionTitle icon={<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>} title="账号信息" />
              <div className="mt-4 space-y-3 text-[13px]">
                <InfoRow label="邮箱" value={profile?.email ?? ""} />
                <InfoRow label="状态" value={profile?.is_activated ? "已激活" : "未激活"} />
                {profile?.created_at && (
                  <InfoRow label="注册时间" value={new Date(profile.created_at).toLocaleDateString("zh-CN")} />
                )}
              </div>
            </section>

            <div className="editorial-divider" />

            {/* ── 退出登录 ── */}
            <section>
              {logoutConfirm ? (
                <div className="flex items-center gap-4">
                  <span className="text-[13px] text-bone/65 font-light">确认退出？</span>
                  <button
                    onClick={handleLogout}
                    className="inline-flex items-center gap-2.5 h-10 px-5 rounded-full border border-starlight/25 bg-starlight/[0.06] text-starlight hover:bg-starlight/[0.12] transition-all duration-500 text-[13px]"
                  >
                    <SignOut size={14} weight="light" />
                    <span>确认退出</span>
                  </button>
                  <button
                    onClick={() => setLogoutConfirm(false)}
                    className="text-[12.5px] text-bone/45 hover:text-bone transition-colors duration-500"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setLogoutConfirm(true)}
                  className="inline-flex items-center gap-2.5 h-10 px-5 rounded-full border border-white/[0.08] bg-white/[0.02] text-bone/60 hover:text-bone hover:border-white/[0.16] hover:bg-white/[0.04] transition-all duration-500 text-[13px]"
                >
                  <SignOut size={14} weight="light" />
                  <span>退出登录</span>
                </button>
              )}
            </section>
          </div>
        )}
      </div>
    </motion.div>
  )
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="text-bone/40">{icon}</span>
      <span className="text-[13px] text-bone/70 font-medium tracking-wide">{title}</span>
    </div>
  )
}

function FieldInput({
  label,
  type,
  value,
  onChange,
  placeholder,
  fieldId,
  onToggleVisibility,
  showPassword,
}: {
  label: string
  type: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  fieldId?: string
  onToggleVisibility?: () => void
  showPassword?: boolean
}) {
  return (
    <div className="flex items-baseline gap-6 border-b border-white/[0.04] pb-2 focus-within:border-starlight/30 transition-colors duration-500">
      <label htmlFor={fieldId} className="text-mono-cosmic text-bone/35 w-16 flex-shrink-0 text-[12px]">
        {label}
      </label>
      <div className="flex-1 relative">
        <input
          id={fieldId}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-transparent text-[14px] text-bone placeholder:text-bone/25 focus:outline-none pr-8"
        />
        {onToggleVisibility && (
          <button
            type="button"
            onClick={onToggleVisibility}
            className="absolute right-0 top-1/2 -translate-y-1/2 text-bone/40 hover:text-starlight transition-colors duration-500"
            aria-label={showPassword ? "隐藏密码" : "显示密码"}
          >
            {showPassword ? <EyeSlash size={14} weight="light" /> : <Eye size={14} weight="light" />}
          </button>
        )}
      </div>
    </div>
  )
}

function scoreStrength(pwd: string): number {
  if (!pwd) return 0
  let s = 0
  if (pwd.length >= 8) s++
  if (pwd.length >= 12) s++
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) s++
  if (/\d/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)) s++
  return Math.min(4, s)
}

function StrengthMeter({ score }: { score: number }) {
  const labels = ["极弱", "稍弱", "可以", "较强", "极佳"]
  const color =
    score >= 4
      ? "bg-starlight"
      : score >= 3
      ? "bg-starlight/70"
      : score >= 2
      ? "bg-starlight/40"
      : score >= 1
      ? "bg-starlight/25"
      : "bg-white/10"
  return (
    <div className="-mt-2 flex items-center gap-2">
      <div className="flex-1 h-px bg-white/[0.06] relative overflow-hidden">
        <div
          className={`h-px ${color} transition-all duration-500`}
          style={{ width: `${(score / 4) * 100}%` }}
        />
      </div>
      <span className="text-mono-cosmic text-bone/40 text-[10.5px] w-10 text-right">
        {score > 0 ? labels[score - 1] : ""}
      </span>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-white/[0.03]">
      <span className="text-bone/40">{label}</span>
      <span className="text-bone/70">{value}</span>
    </div>
  )
}
