"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  User,
  Mail,
  Palette,
  Bell,
  Shield,
  ArrowLeft,
  Check,
  Moon,
  Sun,
  Monitor,
} from "lucide-react";
import { cn } from "@/lib/utils";

type Theme = "light" | "dark" | "system";

interface SettingsState {
  displayName: string;
  email: string;
  theme: Theme;
  notifications: {
    email: boolean;
    desktop: boolean;
    sound: boolean;
  };
  signature: string;
  autoReply: boolean;
  autoReplyMessage: string;
}

export default function SettingsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("account");
  const [settings, setSettings] = useState<SettingsState>({
    displayName: "",
    email: "",
    theme: "system",
    notifications: {
      email: true,
      desktop: true,
      sound: true,
    },
    signature: "",
    autoReply: false,
    autoReplyMessage: "",
  });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const email = localStorage.getItem("user_email") || "";
    const savedSettings = localStorage.getItem("user_settings");
    
    if (savedSettings) {
      setSettings(JSON.parse(savedSettings));
    } else {
      setSettings((prev) => ({
        ...prev,
        email,
        displayName: email.split("@")[0],
      }));
    }
  }, []);

  const handleSave = () => {
    localStorage.setItem("user_settings", JSON.stringify(settings));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const tabs = [
    { id: "account", label: "账号设置", icon: User },
    { id: "appearance", label: "外观设置", icon: Palette },
    { id: "mail", label: "邮件设置", icon: Mail },
    { id: "notifications", label: "通知设置", icon: Bell },
    { id: "security", label: "安全设置", icon: Shield },
  ];

  const themes: { value: Theme; label: string; icon: typeof Sun }[] = [
    { value: "light", label: "浅色模式", icon: Sun },
    { value: "dark", label: "深色模式", icon: Moon },
    { value: "system", label: "跟随系统", icon: Monitor },
  ];

  return (
    <div className="h-full bg-surface-50 overflow-y-auto">
      <div className="max-w-4xl mx-auto p-6">
        {/* Header */}
        <div className="mb-8">
          <Link
            href="/webmail/inbox"
            className="inline-flex items-center text-sm text-surface-500 hover:text-surface-700 mb-4 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 mr-1" />
            返回收件箱
          </Link>
          <h1 className="text-2xl font-display font-bold text-surface-900">
            设置
          </h1>
          <p className="text-surface-500 mt-1">
            管理您的账号、外观和邮件偏好
          </p>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar Tabs */}
          <nav className="lg:w-56 shrink-0">
            <div className="glass-card p-2">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "w-full flex items-center space-x-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer",
                    activeTab === tab.id
                      ? "bg-brand-50 text-brand-700"
                      : "text-surface-600 hover:bg-white/60"
                  )}
                >
                  <tab.icon
                    className={cn(
                      "w-5 h-5",
                      activeTab === tab.id
                        ? "text-brand-600"
                        : "text-surface-400"
                    )}
                  />
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>
          </nav>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="glass-card p-6">
              {/* Account Settings */}
              {activeTab === "account" && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-display font-bold text-surface-900 mb-4">
                      账号信息
                    </h2>
                    <p className="text-sm text-surface-500 mb-6">
                      管理您的基本账号信息
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center space-x-4 mb-6">
                      <div className="h-20 w-20 rounded-full bg-brand-100 flex items-center justify-center">
                        <span className="text-2xl font-bold text-brand-700">
                          {settings.displayName
                            ? settings.displayName[0].toUpperCase()
                            : "U"}
                        </span>
                      </div>
                      <div>
                        <p className="font-medium text-surface-900">
                          {settings.displayName}
                        </p>
                        <p className="text-sm text-surface-500">
                          {settings.email}
                        </p>
                      </div>
                    </div>

                    <div>
                      <label className="label-field">显示名称</label>
                      <input
                        type="text"
                        value={settings.displayName}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            displayName: e.target.value,
                          })
                        }
                        className="input-field"
                        placeholder="请输入显示名称"
                      />
                    </div>

                    <div>
                      <label className="label-field">邮箱地址</label>
                      <input
                        type="email"
                        value={settings.email}
                        disabled
                        className="input-field bg-surface-50"
                      />
                      <p className="text-xs text-surface-400 mt-1">
                        邮箱地址不可修改
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Appearance Settings */}
              {activeTab === "appearance" && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-display font-bold text-surface-900 mb-4">
                      外观设置
                    </h2>
                    <p className="text-sm text-surface-500 mb-6">
                      自定义界面主题和显示偏好
                    </p>
                  </div>

                  <div>
                    <label className="label-field">主题模式</label>
                    <div className="grid grid-cols-3 gap-3 mt-2">
                      {themes.map((theme) => (
                        <button
                          key={theme.value}
                          onClick={() =>
                            setSettings({ ...settings, theme: theme.value })
                          }
                          className={cn(
                            "flex flex-col items-center p-4 rounded-xl border-2 transition-all cursor-pointer",
                            settings.theme === theme.value
                              ? "border-brand-500 bg-brand-50"
                              : "border-surface-200 hover:border-surface-300"
                          )}
                        >
                          <theme.icon
                            className={cn(
                              "w-8 h-8 mb-2",
                              settings.theme === theme.value
                                ? "text-brand-600"
                                : "text-surface-400"
                            )}
                          />
                          <span
                            className={cn(
                              "text-sm font-medium",
                              settings.theme === theme.value
                                ? "text-brand-700"
                                : "text-surface-600"
                            )}
                          >
                            {theme.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-surface-200">
                    <h3 className="text-sm font-medium text-surface-700 mb-4">
                      邮件列表显示
                    </h3>
                    <div className="space-y-3">
                      <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                          type="checkbox"
                          defaultChecked
                          className="w-4 h-4 rounded border-surface-300 text-brand-600 focus:ring-brand-500"
                        />
                        <span className="text-sm text-surface-600">
                          显示邮件预览
                        </span>
                      </label>
                      <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                          type="checkbox"
                          defaultChecked
                          className="w-4 h-4 rounded border-surface-300 text-brand-600 focus:ring-brand-500"
                        />
                        <span className="text-sm text-surface-600">
                          显示发件人头像
                        </span>
                      </label>
                      <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-4 h-4 rounded border-surface-300 text-brand-600 focus:ring-brand-500"
                        />
                        <span className="text-sm text-surface-600">
                          紧凑模式
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Mail Settings */}
              {activeTab === "mail" && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-display font-bold text-surface-900 mb-4">
                      邮件设置
                    </h2>
                    <p className="text-sm text-surface-500 mb-6">
                      配置邮件发送和同步选项
                    </p>
                  </div>

                  <div>
                    <label className="label-field">邮件签名</label>
                    <textarea
                      rows={4}
                      value={settings.signature}
                      onChange={(e) =>
                        setSettings({ ...settings, signature: e.target.value })
                      }
                      className="input-field resize-none"
                      placeholder="在此输入您的邮件签名..."
                    />
                  </div>

                  <div className="pt-4 border-t border-surface-200">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-medium text-surface-700">
                          自动回复
                        </h3>
                        <p className="text-xs text-surface-400 mt-1">
                          在外出时自动回复邮件
                        </p>
                      </div>
                       <button
                        onClick={() =>
                          setSettings({
                            ...settings,
                            autoReply: !settings.autoReply,
                          })
                        }
                        className={cn(
                          "relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer",
                          settings.autoReply ? "bg-brand-600" : "bg-surface-300"
                        )}
                      >
                        <span
                          className={cn(
                            "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                            settings.autoReply
                              ? "translate-x-6"
                              : "translate-x-1"
                          )}
                        />
                      </button>
                    </div>

                    {settings.autoReply && (
                      <div className="mt-4">
                        <textarea
                          rows={3}
                          value={settings.autoReplyMessage}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              autoReplyMessage: e.target.value,
                            })
                          }
                          className="input-field resize-none"
                          placeholder="自动回复内容..."
                        />
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-surface-200">
                    <h3 className="text-sm font-medium text-surface-700 mb-4">
                      同步设置
                    </h3>
                    <div className="space-y-3">
                      <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                          type="checkbox"
                          defaultChecked
                          className="w-4 h-4 rounded border-surface-300 text-brand-600 focus:ring-brand-500"
                        />
                        <span className="text-sm text-surface-600">
                          启用自动同步
                        </span>
                      </label>
                      <div className="flex items-center space-x-3">
                        <span className="text-sm text-surface-600">
                          同步间隔：
                        </span>
                        <select className="input-field w-auto">
                          <option value="5">5 分钟</option>
                          <option value="15" selected>15 分钟</option>
                          <option value="30">30 分钟</option>
                          <option value="60">1 小时</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Notifications Settings */}
              {activeTab === "notifications" && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-display font-bold text-surface-900 mb-4">
                      通知设置
                    </h2>
                    <p className="text-sm text-surface-500 mb-6">
                      管理通知和提醒方式
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center justify-between py-3 border-b border-surface-100">
                      <div>
                        <h3 className="text-sm font-medium text-surface-700">
                          邮件通知
                        </h3>
                        <p className="text-xs text-surface-400 mt-1">
                          收到新邮件时发送通知
                        </p>
                      </div>
                      <button
                        onClick={() =>
                          setSettings({
                            ...settings,
                            notifications: {
                              ...settings.notifications,
                              email: !settings.notifications.email,
                            },
                          })
                        }
                        className={cn(
                          "relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer",
                          settings.notifications.email
                            ? "bg-brand-600"
                            : "bg-surface-300"
                        )}
                      >
                        <span
                          className={cn(
                            "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                            settings.notifications.email
                              ? "translate-x-6"
                              : "translate-x-1"
                          )}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-3 border-b border-surface-100">
                      <div>
                        <h3 className="text-sm font-medium text-surface-700">
                          桌面通知
                        </h3>
                        <p className="text-xs text-surface-400 mt-1">
                          在桌面显示新邮件通知
                        </p>
                      </div>
                      <button
                        onClick={() =>
                          setSettings({
                            ...settings,
                            notifications: {
                              ...settings.notifications,
                              desktop: !settings.notifications.desktop,
                            },
                          })
                        }
                        className={cn(
                          "relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer",
                          settings.notifications.desktop
                            ? "bg-brand-600"
                            : "bg-surface-300"
                        )}
                      >
                        <span
                          className={cn(
                            "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                            settings.notifications.desktop
                              ? "translate-x-6"
                              : "translate-x-1"
                          )}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-3">
                      <div>
                        <h3 className="text-sm font-medium text-surface-700">
                          声音提醒
                        </h3>
                        <p className="text-xs text-surface-400 mt-1">
                          收到新邮件时播放提示音
                        </p>
                      </div>
                      <button
                        onClick={() =>
                          setSettings({
                            ...settings,
                            notifications: {
                              ...settings.notifications,
                              sound: !settings.notifications.sound,
                            },
                          })
                        }
                        className={cn(
                          "relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer",
                          settings.notifications.sound
                            ? "bg-brand-600"
                            : "bg-surface-300"
                        )}
                      >
                        <span
                          className={cn(
                            "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                            settings.notifications.sound
                              ? "translate-x-6"
                              : "translate-x-1"
                          )}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Security Settings */}
              {activeTab === "security" && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-display font-bold text-surface-900 mb-4">
                      安全设置
                    </h2>
                    <p className="text-sm text-surface-500 mb-6">
                      管理账号安全和隐私选项
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="p-4 bg-surface-50 rounded-xl">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-medium text-surface-700">
                            修改密码
                          </h3>
                          <p className="text-xs text-surface-400 mt-1">
                            定期修改密码以保障账号安全
                          </p>
                        </div>
                        <button className="btn-secondary text-sm cursor-pointer">
                          修改
                        </button>
                      </div>
                    </div>

                    <div className="p-4 bg-surface-50 rounded-xl">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-medium text-surface-700">
                            两步验证
                          </h3>
                          <p className="text-xs text-surface-400 mt-1">
                            为账号添加额外安全层
                          </p>
                        </div>
                        <button className="btn-secondary text-sm cursor-pointer">
                          启用
                        </button>
                      </div>
                    </div>

                    <div className="p-4 bg-surface-50 rounded-xl">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-medium text-surface-700">
                            登录历史
                          </h3>
                          <p className="text-xs text-surface-400 mt-1">
                            查看账号登录记录
                          </p>
                        </div>
                        <button className="btn-secondary text-sm cursor-pointer">
                          查看
                        </button>
                      </div>
                    </div>

                    <div className="p-4 bg-red-50 rounded-xl">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-medium text-red-700">
                            删除账号
                          </h3>
                          <p className="text-xs text-red-500 mt-1">
                            永久删除账号及所有数据
                          </p>
                        </div>
                        <button className="px-4 py-2 text-sm font-medium text-red-600 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors cursor-pointer">
                          删除
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Save Button */}
              <div className="mt-8 pt-6 border-t border-surface-200 flex items-center justify-between">
                <p className="text-sm text-surface-400">
                  {saved && (
                    <span className="text-green-600 flex items-center">
                      <Check className="w-4 h-4 mr-1" />
                      设置已保存
                    </span>
                  )}
                </p>
                <button onClick={handleSave} className="btn-primary cursor-pointer">
                  保存设置
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
