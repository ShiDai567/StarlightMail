"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  User,
  Key,
  ArrowLeft,
  Check,
  Save,
  Loader2,
  Shield,
  Trash2,
  RefreshCw,
  Copy,
  Plus,
  X,
  Edit2,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";

type TabType = "profile" | "oauth";

interface UserProfile {
  displayName: string;
  email: string;
  avatar?: string;
}

interface OAuthApp {
  id: string;
  name: string;
  description: string;
  clientId: string;
  clientSecret?: string;
  scopes: string[];
  redirectUri: string;
  createdAt: string;
  lastUsedAt?: string;
  isActive: boolean;
}

interface OAuthFormData {
  name: string;
  description: string;
  redirectUri: string;
  scopes: string[];
}

const AVAILABLE_SCOPES = [
  { id: "profile", label: "用户信息", description: "访问基本用户信息" },
  { id: "email", label: "邮箱地址", description: "访问邮箱地址" },
  { id: "mail:read", label: "读取邮件", description: "读取邮件内容" },
  { id: "mail:write", label: "发送邮件", description: "发送和管理邮件" },
];

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<TabType>("profile");
  const [profile, setProfile] = useState<UserProfile>({
    displayName: "",
    email: "",
  });
  const [oauthApps, setOAuthApps] = useState<OAuthApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // OAuth Modal States
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingApp, setEditingApp] = useState<OAuthApp | null>(null);
  const [formData, setFormData] = useState<OAuthFormData>({
    name: "",
    description: "",
    redirectUri: "",
    scopes: ["profile"],
  });
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete Confirm
  const [deleteConfirm, setDeleteConfirm] = useState<OAuthApp | null>(null);

  useEffect(() => {
    loadProfile();
    loadOAuthApps();
  }, []);

  const loadProfile = async () => {
    try {
      const email = localStorage.getItem("user_email") || "";
      const savedSettings = localStorage.getItem("user_settings");
      
      if (savedSettings) {
        const settings = JSON.parse(savedSettings);
        setProfile({
          displayName: settings.displayName || email.split("@")[0],
          email,
        });
      } else {
        setProfile({
          displayName: email.split("@")[0],
          email,
        });
      }
    } catch (err) {
      console.error("Failed to load profile:", err);
    }
  };

  const loadOAuthApps = async () => {
    try {
      setLoading(true);
      const response = await api.get<{ data: OAuthApp[] }>("/oauth/apps");
      setOAuthApps(response.data || []);
    } catch (err) {
      console.error("Failed to load OAuth apps:", err);
      setOAuthApps([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    setError(null);
    try {
      localStorage.setItem(
        "user_settings",
        JSON.stringify({
          displayName: profile.displayName,
        })
      );
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err: any) {
      setError(err.message || "保存失败");
    } finally {
      setSaving(false);
    }
  };

  // OAuth CRUD Operations
  const openCreateModal = () => {
    setModalMode("create");
    setEditingApp(null);
    setFormData({
      name: "",
      description: "",
      redirectUri: "",
      scopes: ["profile"],
    });
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (app: OAuthApp) => {
    setModalMode("edit");
    setEditingApp(app);
    setFormData({
      name: app.name,
      description: app.description,
      redirectUri: app.redirectUri,
      scopes: app.scopes,
    });
    setFormError(null);
    setShowModal(true);
  };

  const handleSubmitForm = async () => {
    setFormLoading(true);
    setFormError(null);

    try {
      if (modalMode === "create") {
        const response = await api.post<{ data: OAuthApp }>("/oauth/apps", {
          name: formData.name,
          description: formData.description,
          redirectUri: formData.redirectUri,
          scopes: formData.scopes,
        });
        setOAuthApps((prev) => [...prev, response.data]);
      } else if (editingApp) {
        const response = await api.put<{ data: OAuthApp }>(
          `/oauth/apps/${editingApp.id}`,
          {
            name: formData.name,
            description: formData.description,
            redirectUri: formData.redirectUri,
            scopes: formData.scopes,
          }
        );
        setOAuthApps((prev) =>
          prev.map((app) => (app.id === editingApp.id ? response.data : app))
        );
      }
      setShowModal(false);
    } catch (err: any) {
      setFormError(err.message || "操作失败");
    } finally {
      setFormLoading(false);
    }
  };

  const handleDeleteApp = async () => {
    if (!deleteConfirm) return;

    try {
      await api.del(`/oauth/apps/${deleteConfirm.id}`);
      setOAuthApps((prev) => prev.filter((app) => app.id !== deleteConfirm.id));
      setDeleteConfirm(null);
    } catch (err: any) {
      setError(err.message || "删除失败");
    }
  };

  const handleToggleActive = async (app: OAuthApp) => {
    try {
      const response = await api.put<{ data: OAuthApp }>(
        `/oauth/apps/${app.id}`,
        { isActive: !app.isActive }
      );
      setOAuthApps((prev) =>
        prev.map((a) => (a.id === app.id ? response.data : a))
      );
    } catch (err: any) {
      setError(err.message || "更新状态失败");
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const toggleScope = (scopeId: string) => {
    setFormData((prev) => ({
      ...prev,
      scopes: prev.scopes.includes(scopeId)
        ? prev.scopes.filter((s) => s !== scopeId)
        : [...prev.scopes, scopeId],
    }));
  };

  const tabs = [
    { id: "profile" as TabType, label: "账号信息", icon: User },
    { id: "oauth" as TabType, label: "OAuth2 授权管理", icon: Key },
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
            管理您的账号信息和第三方应用授权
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
              {/* Profile Settings */}
              {activeTab === "profile" && (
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
                    {/* Avatar Section */}
                    <div className="flex items-center space-x-6 mb-8">
                      <div className="relative group">
                        <div className="h-24 w-24 rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 flex items-center justify-center shadow-lg">
                          <span className="text-3xl font-bold text-white">
                            {profile.displayName
                              ? profile.displayName[0].toUpperCase()
                              : "U"}
                          </span>
                        </div>
                        <div className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <button className="text-white text-xs font-medium">
                            更换头像
                          </button>
                        </div>
                      </div>
                      <div>
                        <p className="font-medium text-surface-900 text-lg">
                          {profile.displayName}
                        </p>
                        <p className="text-sm text-surface-500">
                          {profile.email}
                        </p>
                      </div>
                    </div>

                    {/* Display Name */}
                    <div className="space-y-2">
                      <label className="label-field">显示名称</label>
                      <input
                        type="text"
                        value={profile.displayName}
                        onChange={(e) =>
                          setProfile({
                            ...profile,
                            displayName: e.target.value,
                          })
                        }
                        className="input-field"
                        placeholder="请输入显示名称"
                      />
                      <p className="text-xs text-surface-400">
                        此名称将显示在您的个人资料中
                      </p>
                    </div>

                    {/* Email */}
                    <div className="space-y-2">
                      <label className="label-field">邮箱地址</label>
                      <input
                        type="email"
                        value={profile.email}
                        disabled
                        className="input-field bg-surface-50 cursor-not-allowed"
                      />
                      <p className="text-xs text-surface-400">
                        邮箱地址不可修改
                      </p>
                    </div>
                  </div>

                  {/* Error Message */}
                  {error && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                      {error}
                    </div>
                  )}

                  {/* Save Button */}
                  <div className="pt-6 border-t border-surface-200 flex items-center justify-between">
                    <p className="text-sm text-surface-400">
                      {saved && (
                        <span className="text-green-600 flex items-center">
                          <Check className="w-4 h-4 mr-1" />
                          设置已保存
                        </span>
                      )}
                    </p>
                    <button
                      onClick={handleSaveProfile}
                      disabled={saving}
                      className="btn-primary cursor-pointer disabled:opacity-50"
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4 mr-2" />
                      )}
                      保存设置
                    </button>
                  </div>
                </div>
              )}

              {/* OAuth Apps Settings */}
              {activeTab === "oauth" && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-display font-bold text-surface-900 mb-1">
                        OAuth2 授权管理
                      </h2>
                      <p className="text-sm text-surface-500">
                        管理已授权的第三方应用访问权限
                      </p>
                    </div>
                    <button
                      onClick={openCreateModal}
                      className="btn-primary cursor-pointer"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      添加应用
                    </button>
                  </div>

                  {loading ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
                    </div>
                  ) : oauthApps.length === 0 ? (
                    <div className="text-center py-12 border-2 border-dashed border-surface-200 rounded-xl">
                      <Shield className="w-12 h-12 text-surface-300 mx-auto mb-4" />
                      <p className="text-surface-500 mb-2">
                        暂无已授权的第三方应用
                      </p>
                      <p className="text-sm text-surface-400">
                        点击"添加应用"创建新的 OAuth2 应用
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {oauthApps.map((app) => (
                        <div
                          key={app.id}
                          className={cn(
                            "p-4 rounded-xl border transition-colors",
                            app.isActive
                              ? "bg-surface-50 border-surface-200 hover:border-surface-300"
                              : "bg-surface-50/50 border-surface-200/50 opacity-75"
                          )}
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center space-x-3">
                                <h3 className="font-medium text-surface-900">
                                  {app.name}
                                </h3>
                                {app.isActive ? (
                                  <span className="px-2 py-0.5 text-xs font-medium bg-green-100 text-green-700 rounded-full">
                                    活跃
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 text-xs font-medium bg-surface-100 text-surface-500 rounded-full">
                                    已禁用
                                  </span>
                                )}
                              </div>
                              <p className="text-sm text-surface-500 mt-1">
                                {app.description}
                              </p>
                            </div>
                          </div>

                          <div className="mt-4 space-y-3">
                            {/* Client ID */}
                            <div className="flex items-center space-x-2">
                              <span className="text-xs text-surface-400 w-20">
                                Client ID:
                              </span>
                              <code className="text-xs bg-surface-100 px-2 py-1 rounded font-mono text-surface-700">
                                {app.clientId}
                              </code>
                              <button
                                onClick={() => copyToClipboard(app.clientId)}
                                className="p-1 text-surface-400 hover:text-surface-600 transition-colors cursor-pointer"
                                title="复制"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Redirect URI */}
                            <div className="flex items-center space-x-2">
                              <span className="text-xs text-surface-400 w-20">
                                回调地址:
                              </span>
                              <code className="text-xs bg-surface-100 px-2 py-1 rounded font-mono text-surface-700 truncate max-w-md">
                                {app.redirectUri}
                              </code>
                            </div>

                            {/* Scopes */}
                            <div className="flex items-center space-x-2">
                              <span className="text-xs text-surface-400 w-20">
                                权限范围:
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {app.scopes.map((scope) => (
                                  <span
                                    key={scope}
                                    className="px-2 py-0.5 text-xs bg-brand-50 text-brand-700 rounded-full"
                                  >
                                    {scope}
                                  </span>
                                ))}
                              </div>
                            </div>

                            {/* Timestamps */}
                            <div className="flex items-center space-x-4 text-xs text-surface-400">
                              <span>
                                创建时间:{" "}
                                {new Date(app.createdAt).toLocaleDateString(
                                  "zh-CN"
                                )}
                              </span>
                              {app.lastUsedAt && (
                                <span>
                                  最近使用:{" "}
                                  {new Date(
                                    app.lastUsedAt
                                  ).toLocaleDateString("zh-CN")}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Actions */}
                          <div className="mt-4 pt-4 border-t border-surface-200 flex items-center space-x-3">
                            <button
                              onClick={() => handleToggleActive(app)}
                              className={cn(
                                "flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer",
                                app.isActive
                                  ? "text-surface-600 bg-white border-surface-200 hover:bg-surface-50"
                                  : "text-green-600 bg-white border-green-200 hover:bg-green-50"
                              )}
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>{app.isActive ? "禁用" : "启用"}</span>
                            </button>
                            <button
                              onClick={() => openEditModal(app)}
                              className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-surface-600 bg-white border border-surface-200 rounded-lg hover:bg-surface-50 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>编辑</span>
                            </button>
                            <button
                              onClick={() => setDeleteConfirm(app)}
                              className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-red-600 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>删除</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Error Message */}
                  {error && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center">
                      <AlertCircle className="w-4 h-4 mr-2" />
                      {error}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col animate-fade-in-up">
            <div className="flex items-center justify-between px-6 py-4 border-b border-surface-200/60">
              <h2 className="text-lg font-display font-bold text-surface-900">
                {modalMode === "create" ? "添加应用" : "编辑应用"}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="p-2 rounded-lg hover:bg-surface-100 text-surface-400 hover:text-surface-600 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              {/* App Name */}
              <div className="space-y-2">
                <label className="label-field">应用名称 *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  className="input-field"
                  placeholder="请输入应用名称"
                />
              </div>

              {/* Description */}
              <div className="space-y-2">
                <label className="label-field">应用描述</label>
                <textarea
                  rows={3}
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  className="input-field resize-none"
                  placeholder="请输入应用描述"
                />
              </div>

              {/* Redirect URI */}
              <div className="space-y-2">
                <label className="label-field">回调地址 *</label>
                <input
                  type="url"
                  value={formData.redirectUri}
                  onChange={(e) =>
                    setFormData({ ...formData, redirectUri: e.target.value })
                  }
                  className="input-field"
                  placeholder="https://example.com/callback"
                />
                <p className="text-xs text-surface-400">
                  授权成功后的回调地址
                </p>
              </div>

              {/* Scopes */}
              <div className="space-y-2">
                <label className="label-field">权限范围 *</label>
                <div className="space-y-2">
                  {AVAILABLE_SCOPES.map((scope) => (
                    <label
                      key={scope.id}
                      className={cn(
                        "flex items-center space-x-3 p-3 rounded-xl border cursor-pointer transition-colors",
                        formData.scopes.includes(scope.id)
                          ? "border-brand-500 bg-brand-50"
                          : "border-surface-200 hover:border-surface-300"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={formData.scopes.includes(scope.id)}
                        onChange={() => toggleScope(scope.id)}
                        className="w-4 h-4 rounded border-surface-300 text-brand-600 focus:ring-brand-500"
                      />
                      <div>
                        <span className="text-sm font-medium text-surface-700">
                          {scope.label}
                        </span>
                        <p className="text-xs text-surface-400">
                          {scope.description}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center">
                  <AlertCircle className="w-4 h-4 mr-2" />
                  {formError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-surface-200/60 flex items-center justify-end space-x-3">
              <button
                onClick={() => setShowModal(false)}
                className="btn-secondary cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={handleSubmitForm}
                disabled={
                  formLoading ||
                  !formData.name.trim() ||
                  !formData.redirectUri.trim() ||
                  formData.scopes.length === 0
                }
                className="btn-primary cursor-pointer disabled:opacity-50"
              >
                {formLoading ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 mr-2" />
                )}
                {modalMode === "create" ? "创建" : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md animate-fade-in-up">
            <div className="p-6">
              <div className="flex items-center justify-center w-12 h-12 rounded-full bg-red-100 mx-auto mb-4">
                <Trash2 className="w-6 h-6 text-red-600" />
              </div>
              <h3 className="text-lg font-display font-bold text-surface-900 text-center mb-2">
                确认删除
              </h3>
              <p className="text-sm text-surface-500 text-center">
                确定要删除应用「{deleteConfirm.name}」吗？此操作不可恢复。
              </p>
            </div>
            <div className="px-6 py-4 border-t border-surface-200/60 flex items-center justify-end space-x-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="btn-secondary cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={handleDeleteApp}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors cursor-pointer"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
