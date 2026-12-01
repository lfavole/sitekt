from typing import Callable

try:
    import minify_html
except ImportError:
    minify_html = None
from django.http import HttpRequest, HttpResponse
from django.shortcuts import redirect
from django.urls import Resolver404, resolve
from django.utils.cache import add_never_cache_headers


class MinifyHtmlMiddleware:
    sync_capable = True
    async_capable = True

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]):
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        response = self.get_response(request)
        if self.should_minify(request, response):
            content = response.content.decode(response.charset)
            try:
                content = minify_html.minify(  # type: ignore
                    content,
                    minify_css=True,
                    minify_js=True,
                )
            except:
                return response
            response.content = content
            if "Content-Length" in response:
                response["Content-Length"] = len(response.content)
        return response

    def should_minify(self, request: HttpRequest, response: HttpResponse) -> bool:
        return (
            bool(minify_html)
            and not getattr(response, "streaming", False)
            and (request.resolver_match is None or getattr(request.resolver_match.func, "should_minify_html", True))
            and response.get("Content-Encoding", "") == ""
            and response.get("Content-Type", "").split(";", 1)[0] == "text/html"
        )


class NeverCacheMiddleware:
    sync_capable = True
    async_capable = True

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]):
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        response = self.get_response(request)
        add_never_cache_headers(response)
        return response


class ForceTrailingSlashMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)

        if (
            response.status_code == 404
            and request.method in ("GET", "HEAD")
            and not request.path_info.endswith("/")
        ):
            new_path = f"{request.path_info}/"
            try:
                # Check that a valid route exists with the final slash
                resolve(new_path)
            except Resolver404:
                return response

            if request.META.get("QUERY_STRING"):
                new_path += f"?{request.META['QUERY_STRING']}"
            return redirect(new_path, permanent=True)

        return response
