export type FolderId =
  | "inbox"
  | "starred"
  | "sent"
  | "drafts"
  | "junk"
  | "archive"
  | "trash"

export type LabelId = "cosmology" | "astrometry" | "optics" | "field-notes" | "club"

export interface Email {
  id: string
  folder: Exclude<FolderId, "starred">
  starred: boolean
  unread: boolean
  labels: LabelId[]
  from: { name: string; email: string; initials: string }
  to: string
  subject: string
  preview: string
  /**
   * 正文段落（从纯文本切分而来）。
   * 用途：搜索索引、纯文本预览视图。
   */
  body: string[]
  /**
   * 原始 HTML（来自后端 detail 端点的 body 字段）。
   * 仅在详情拉取后存在；用于默认的「HTML 视图」。
   */
  bodyHtml?: string
  /**
   * 纯文本（从 bodyHtml 去除标签得到）。
   * 与 body 等价但保留为字符串，方便按行渲染。
   */
  bodyText?: string
  /** 列表与读信页显示的完整日期 */
  date: string
  /** 列表列上使用的简短时间戳 */
  stamp: string
  card?: "sky-report" | "salon-invite" | "expedition"
  attachments?: { name: string; size: string }[]
}

export const labels: Record<LabelId, { name: string; tone: string }> = {
  cosmology: { name: "宇宙学", tone: "bg-starlight" },
  astrometry: { name: "天体测量", tone: "bg-aurora" },
  optics: { name: "光学", tone: "bg-nebula" },
  "field-notes": { name: "野外科考", tone: "bg-bone-dim" },
  club: { name: "会员之约", tone: "bg-starlight-soft" },
}

export const emails: Email[] = [
  {
    id: "m-001",
    folder: "inbox",
    starred: true,
    unread: true,
    labels: ["club"],
    from: {
      name: "Maren Olafsson",
      email: "maren@nocturne.journal",
      initials: "MO",
    },
    to: "you@nocturne.journal",
    subject: "第十四期 — 送印前的最后一遍校对",
    preview:
      "最终校样见附件。Karoo 那篇有三处小改动，星图需要补一句新的图注……",
    body: [
      "最终校样见附件。Karoo 那篇有三处小改动，星图需要补一句新的图注——我已在页边写好，请你在送去印厂之前过一遍，周五付印。",
      "昴星团那张我心里最没底。新裁切把视线引向右下角，原版并没有这个感觉；而为此丢掉左侧的尘埃带，我不确定值不值。再读一遍时告诉我意见——如果你也认同，我们就回退到未裁切版本，整页就此定稿。",
      "其余都稳了。会员通告按计划在秋分那天发——我已经把 22 日的草稿排进了队列。唯一让我拿不准的是称呼。\"亲爱的会员们\"对我们这个圈子来说太正式。\"朋友们，\"也许合适，下方再加一句关于新席位的简短说明。",
    ],
    date: "5月21日 周三 · 09:14",
    stamp: "09:14",
    attachments: [
      { name: "issue-14-final.pdf", size: "4.2 MB" },
      { name: "karoo-改动-说明.md", size: "12 KB" },
    ],
  },
  {
    id: "m-002",
    folder: "inbox",
    starred: false,
    unread: true,
    labels: ["astrometry", "field-notes"],
    from: {
      name: "Mauna Kea Observatory",
      email: "night-report@mko.hawaii.edu",
      initials: "MK",
    },
    to: "you@nocturne.journal",
    subject: "今晚天象速报 — 5月21日",
    preview:
      "残月，照明率 14.2%。月落 04:12，月升 22:48。23:00 后仙女座高悬南天……",
    body: [
      "今夜晚条件良好——视宁度 22:00 后可达 0.6 角秒，透明度高于均值。给刊物一则短讯，记录里另附长版。",
      "今夜的残月又细又迟；若你计划观测，月落与天文晨光始之间的窗口最值得把握。仙女座在南方高悬，适合广域拍摄；武仙座 τ 流星雨虽已过极大，今夜晴朗的话，长曝仍值得一试。",
      "撒哈拉沙尘预计周五抵达。透明度可能在未来 36 小时略有下降；广域题材基本不受影响，窄带观测会稍微敏感一些。",
    ],
    date: "5月21日 周三 · 19:02",
    stamp: "19:02",
    card: "sky-report",
  },
  {
    id: "m-003",
    folder: "inbox",
    starred: false,
    unread: true,
    labels: ["field-notes"],
    from: {
      name: "Idris Tarrant",
      email: "idris@nocturne.journal",
      initials: "IT",
    },
    to: "you@nocturne.journal",
    subject: "仙女座篇的摄影笔记",
    preview:
      "我又过了一遍原始 RAW，认为可以在不增加明显噪点的情况下把左侧的尘埃找回来……",
    body: [
      "我又过了一遍原始 RAW，认为可以在不增加明显噪点的情况下把左侧的尘埃找回来——用第二晚被剔除的子帧再做一次叠加即可。渲染完成后我发你导出件，明天下午之前。",
      "图注的事，我倾向不标机型。这篇写的是天空，不是器材，我担心型号把读者从画面里拉出来。如果你不同意，可以折中写\"未改机全画幅\"，到此为止。",
    ],
    date: "5月20日 周二 · 22:41",
    stamp: "周二",
  },
  {
    id: "m-004",
    folder: "inbox",
    starred: true,
    unread: false,
    labels: ["optics"],
    from: {
      name: "Halldór Magnússon",
      email: "h.magnusson@simnet.is",
      initials: "HM",
    },
    to: "you@nocturne.journal",
    subject: "回复：Dobsonian 制作 — 最终尺寸",
    preview:
      "我对照了调焦筒行程与镜筒位置，最低倍目镜下还有 14mm 的内调焦余量……",
    body: [
      "我对照了调焦筒行程与镜筒位置，最低倍目镜下还有 14mm 的内调焦余量，比预想的多。次镜需要向调焦座方向平移 6mm 以平衡光路——这周末我把垫片做出来。",
      "最后一项：我订的特氟龙垫高度不对，已经重新订 3/8 寸款，周四到货。如果天气配合，周六仍可收工。",
    ],
    date: "5月19日 周一 · 14:08",
    stamp: "周一",
  },
  {
    id: "m-005",
    folder: "inbox",
    starred: false,
    unread: false,
    labels: ["club"],
    from: {
      name: "The Constellation Club",
      email: "circle@nocturne.journal",
      initials: "CC",
    },
    to: "members@nocturne.journal",
    subject: "秋分开放 — 还有两周",
    preview:
      "秋季圆桌还剩 88 个席位。申请于 6 月 4 日日出时开放，额满即止……",
    body: [
      "秋季圆桌还剩 88 个席位。申请于 6 月 4 日日出时开放，额满即止——若按近三次秋分开放的曲线推算，应当在一周之内满员。",
      "本季我们做了一处小调整。在册会员可在自己续费的同一信封中，附上一位客人的提名，仅限当季一次。提名不结转、不立先例。我们之所以提一笔，是因为有几位会员私下问过——想给朋友介绍这本刊物，又不愿等空席。",
    ],
    date: "5月18日 周日 · 08:00",
    stamp: "周日",
    card: "salon-invite",
  },
  {
    id: "m-006",
    folder: "inbox",
    starred: false,
    unread: false,
    labels: ["club", "field-notes"],
    from: {
      name: "Kyoto Salon",
      email: "kyoto@nocturne.journal",
      initials: "KS",
    },
    to: "you@nocturne.journal",
    subject: "回执 — 十月雅集",
    preview:
      "建仁寺别院十月雅集还剩 6 个席位。本期共读篇目为……",
    body: [
      "建仁寺别院十月雅集还剩 6 个席位。本期共读篇目是 Karoo 那篇长文（先于印刷版印出），另加观测团队一段关于月末沙尘的简报。",
      "请直接回信至本地址，按惯例写两行——你的全名，以及你最想聊的一句话——我会在周五发出正式邀请。",
    ],
    date: "5月17日 周六 · 11:30",
    stamp: "周六",
  },
  {
    id: "m-007",
    folder: "inbox",
    starred: false,
    unread: false,
    labels: ["field-notes", "cosmology"],
    from: {
      name: "Atacama Field Expedition",
      email: "expedition@nocturne.journal",
      initials: "AF",
    },
    to: "you@nocturne.journal",
    subject: "行程草案 v2",
    preview:
      "更新版路线见附件。我们缩短了第三天的车程，并在……",
    body: [
      "更新版路线见附件。我们缩短了第三天的车程，加了半晚在 ALMA 访客台地的观测——比原营地的南天窗口更宽。",
      "衣物清单不变。我们把租来的帐篷换成了稍大的三人款——给器材箱留出更宽裕的空间，午后大风里也更稳。",
    ],
    date: "5月16日 周五 · 17:55",
    stamp: "周五",
    card: "expedition",
    attachments: [{ name: "行程-v2.pdf", size: "920 KB" }],
  },
  {
    id: "m-008",
    folder: "inbox",
    starred: false,
    unread: false,
    labels: [],
    from: {
      name: "S. Lindqvist — The Verge",
      email: "s.lindqvist@theverge.com",
      initials: "SL",
    },
    to: "editor@nocturne.journal",
    subject: "采访邀约 — 慢媒体长文",
    preview:
      "我正在为杂志撰写一篇 4000 字专题，关于那些以慢于新闻周期节奏出版的独立刊物……",
    body: [
      "我正在为杂志撰写一篇 4000 字专题，关于那些以慢于新闻周期节奏出版的独立刊物，希望能就 Nocturne 的编辑节奏——尤其是按天象而非日历排期的方式——与你做一次长谈。",
      "文章将刊于秋季印刷版，并附一篇较短的线上篇目。编辑问题可提前发来，付印前也欢迎事实核查。",
    ],
    date: "5月15日 周四 · 10:22",
    stamp: "周四",
  },
  {
    id: "m-009",
    folder: "drafts",
    starred: false,
    unread: false,
    labels: ["cosmology"],
    from: {
      name: "我",
      email: "you@nocturne.journal",
      initials: "YO",
    },
    to: "maren@nocturne.journal",
    subject: "回复：第十四期 — 送印前的最后一遍校对",
    preview:
      "我同意把昴星团还原成未裁切版本。它更对得起这一页……",
    body: [
      "我同意把昴星团还原成未裁切版本。它更对得起这一页：左侧的尘埃带在做裁切本想做的工作，而且不让人感觉是被\"摆\"出来的。",
      "图注我会写\"未改机全画幅，4 小时叠加\"，不标机型。如有人问，方法说明里可以提一嘴。",
    ],
    date: "5月21日 周三 · 11:02",
    stamp: "11:02",
  },
  {
    id: "m-010",
    folder: "sent",
    starred: false,
    unread: false,
    labels: ["club"],
    from: {
      name: "我",
      email: "you@nocturne.journal",
      initials: "YO",
    },
    to: "members@nocturne.journal",
    subject: "九月信 — 在新月寄出",
    preview:
      "九月信已送达。本月两篇：雷克雅未克沙龙的短报，以及……",
    body: [
      "九月信已送达。本月两篇：雷克雅未克沙龙的短报，外加一则较长的笔记，谈秋分开放的小调整——即\"当季一次的客人提名\"。细则挂在会员页；信件本身是同一段话更周全的版本。",
    ],
    date: "5月13日 周二 · 07:30",
    stamp: "周二",
  },
  {
    id: "m-011",
    folder: "archive",
    starred: true,
    unread: false,
    labels: ["cosmology", "field-notes"],
    from: {
      name: "Karoo Array Team",
      email: "k-array@skasa.ac.za",
      initials: "KA",
    },
    to: "editor@nocturne.journal",
    subject: "回复：《聆听第一束光》— 方法学问答",
    preview:
      "附件是你提的六个方法学问题的答案。我们按你发来的顺序整理，并补了……",
    body: [
      "附件是你提的六个方法学问题的答案。我们按你发来的顺序整理，并补了一段关于新相关器的短文——我们觉得这是整个故事里最重要的一环，但放在长访谈里容易被略过。",
      "两处小的事实订正：阵列是 64 面天线，不是 70；本轮观测的积分时间是 18 个月，不是 24。答案里都已写明，送印前请同步更新。",
    ],
    date: "5月12日 周一 · 14:11",
    stamp: "12日",
  },
]
