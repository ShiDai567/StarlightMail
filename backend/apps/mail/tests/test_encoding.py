"""
MIME 头与正文字节流解码的回归测试。

背景：部分服务商（QQ 邮箱等）会发送未编码的原始 8-bit 头，或声明错误的
charset。旧实现 `content.decode(charset or "utf-8", errors="replace")` 会把
每个无效字节替换成 U+FFFD（例如「余额充值成功」的 18 个 UTF-8 字节 →
18 个替换符），且无法恢复。这里的测试锁定健壮解码行为。
"""

import base64

from email.parser import BytesParser

from apps.mail.services import (
    IMAPMailService,
    _decode_bytes_best_effort,
    _decode_mime_header,
    sanitize_email_html,
)

SUBJECT_CN = "余额充值成功"


def _b64(word: str, charset: str) -> str:
    """构造 =?charset?B?...?= 编码词。"""
    raw = word.encode(charset)
    return f"=?{charset}?B?{base64.b64encode(raw).decode()}?="


class TestDecodeMimeHeader:
    def test_standard_utf8_b_encoded(self):
        assert _decode_mime_header(_b64(SUBJECT_CN, "utf-8")) == SUBJECT_CN

    def test_gbk_b_encoded(self):
        # 常见国内服务商：GBK 声明 + GBK 字节
        assert _decode_mime_header(_b64(SUBJECT_CN, "gbk")) == SUBJECT_CN

    def test_gb2312_declared_maps_to_gb18030(self):
        header = _b64(SUBJECT_CN, "gb18030").replace("gb18030", "gb2312")
        assert _decode_mime_header(header) == SUBJECT_CN

    def test_unknown_charset_label(self):
        # 声明了不存在的 charset：按字节内容自动识别 utf-8
        header = _b64(SUBJECT_CN, "utf-8").replace("=?utf-8?", "=?x-made-up?")
        assert _decode_mime_header(header) == SUBJECT_CN

    def test_raw_8bit_utf8_header_via_compat32(self):
        # 服务商违反 RFC 直接把 UTF-8 字节写进头 —— compat32 解析后是带
        # surrogate 的字符串，必须还原为字节再解码，而不是逐字节替换成 U+FFFD
        raw = (
            b"From: a@b.c\r\n"
            b"Subject: [AI2API] "
            + SUBJECT_CN.encode("utf-8")
            + b"\r\n\r\nbody"
        )
        msg = BytesParser().parsebytes(raw)
        decoded = _decode_mime_header(msg.get("Subject", ""))
        assert decoded == f"[AI2API] {SUBJECT_CN}"
        assert "\ufffd" not in decoded

    def test_raw_8bit_gbk_header(self):
        gbk_bytes = SUBJECT_CN.encode("gb18030")
        raw = b"Subject: " + gbk_bytes + b"\r\n\r\n"
        msg = BytesParser().parsebytes(raw)
        assert _decode_mime_header(msg.get("Subject", "")) == SUBJECT_CN

    def test_empty_and_none(self):
        assert _decode_mime_header("") == ""
        assert _decode_mime_header(None) == ""

    def test_plain_ascii_passthrough(self):
        assert _decode_mime_header("[AI2API] hello") == "[AI2API] hello"

    def test_no_surrogates_reach_result_on_mixed_failure(self):
        # 即使最终无法完美还原，也不允许 surrogate 残留（会导致 PG 写入报错）
        value = "[AI2API] " + "".join(chr(0xDC80 + i % 0x50) for i in range(6))
        result = _decode_mime_header(value)
        assert all(not ("\udc80" <= ch <= "\udcff") for ch in result)


class TestDecodeBytesBestEffort:
    def test_explicit_charset_honored(self):
        data = SUBJECT_CN.encode("gb18030")
        assert _decode_bytes_best_effort(data, "gbk") == SUBJECT_CN

    def test_wrong_declaration_recovers_by_probing(self):
        # 声明 us-ascii 但实际是 utf-8 字节（线上乱码场景）
        data = SUBJECT_CN.encode("utf-8")
        assert _decode_bytes_best_effort(data, "us-ascii") == SUBJECT_CN

    def test_unknown_label_probes_utf8(self):
        data = SUBJECT_CN.encode("utf-8")
        assert _decode_bytes_best_effort(data, "x-made-up") == SUBJECT_CN

    def test_gbk_bytes_without_declaration(self):
        data = SUBJECT_CN.encode("gb18030")
        assert _decode_bytes_best_effort(data, None) == SUBJECT_CN


class TestExtractBody:
    def test_html_body_with_wrong_charset_label(self):
        from email.message import Message

        html_cn = "<html><body><h1>余额充值成功</h1></body></html>"
        msg = Message()
        msg.set_type("text/html")
        # 声明 us-ascii，实际 utf-8 字节
        msg["Content-Type"] = 'text/html; charset="us-ascii"'
        msg.set_payload(html_cn.encode("utf-8"))
        html, text = IMAPMailService._extract_body(msg)
        assert "余额充值成功" in html
        assert text == ""


class TestSanitizeEmailHtml:
    def test_strips_script_blocks(self):
        dirty = "<p>ok</p><script>alert(1)</script><p>fine</p>"
        clean = sanitize_email_html(dirty)
        assert "<script" not in clean.lower()
        assert "<p>ok</p>" in clean and "<p>fine</p>" in clean

    def test_strips_unclosed_script_tag(self):
        clean = sanitize_email_html("<div>a</div><script src='//evil.com/x.js'>")
        assert "script" not in clean.lower()

    def test_strips_event_handlers(self):
        dirty = '<img src="x.png" onerror="alert(1)"><a onclick=\'steal()\'>t</a>'
        clean = sanitize_email_html(dirty)
        assert "onerror" not in clean.lower()
        assert "onclick" not in clean.lower()
        assert '<img src="x.png">' in clean

    def test_neutralizes_js_protocol_links(self):
        dirty = "<a href='javascript:alert(1)'>c</a>"
        clean = sanitize_email_html(dirty)
        assert "javascript:" not in clean.lower()

    def test_keeps_normal_style_and_content(self):
        dirty = '<style>p{color:red}</style><p style="color:blue">正文</p>'
        clean = sanitize_email_html(dirty)
        assert "<style>" in clean
        assert "正文" in clean

    def test_empty_passthrough(self):
        assert sanitize_email_html("") == ""

    def test_extract_body_applies_sanitization(self):
        from email.message import Message

        msg = Message()
        msg.set_type("text/html")
        msg.set_payload(
            b"<p>hi</p><script>alert(1)</script>", )
        html, _ = IMAPMailService._extract_body(msg)
        assert "<script" not in html.lower()
        assert "hi" in html
