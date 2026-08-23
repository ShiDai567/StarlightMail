"""
路径尾斜杠兼容中间件。

背景：
    Django 的 APPEND_SLASH 只会对 GET 请求自动 301 补斜杠；POST / PUT / DELETE
    因重定向会丢失请求体而直接 404。当前端与后端的斜杠约定不一致时
    （例如线上后端路由是 "auth/login/"，前端请求 "auth/login"），就会出现
    「GET 全部正常、登录等 POST 全部 404」的疑难杂症。

行为：
    命中路由返回 404 时，尝试用「补上 / 或去掉 /」的等价路径在服务端内部
    重新解析一次，不发起 HTTP 重定向，任何方法都安全。

放置位置：
    放在 CommonMiddleware 之后即可（越靠后越不干扰正常请求的耗时，
    因为它只在 404 时才介入）。
"""

from django.http import HttpRequest, HttpResponse


class OptionalSlashMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        response = self.get_response(request)
        if response.status_code != 404:
            return response

        # 只重试一次，避免两种路径都 404 时在自身之间来回递归
        if getattr(request, "_slash_retry_done", False):
            return response
        request._slash_retry_done = True

        path = request.path
        if not path or path == "/":
            return response

        # 计算等价路径：有尾斜杠则去掉，没有则补上
        alternate = path.rstrip("/") if path.endswith("/") else path + "/"
        if alternate == path:
            return response

        # 服务端内部改写路径并重新走一遍完整的中间件链 + URL 解析
        request.path = alternate
        request.path_info = alternate
        return self.get_response(request)
