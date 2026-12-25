"""Verify the deployed public routes and distinguish real pages from a 404."""
import argparse
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ORIGIN = "https://variana.nl"
SITE = Path(__file__).resolve().parent.parent
SECURITY_HEADERS = (
    "Strict-Transport-Security", "Cross-Origin-Opener-Policy",
    "X-Frame-Options", "Content-Security-Policy",
)


class Document(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.lang = ""
        self.main_count = 0
        self.canonicals = []
        self.robots = ""
        self.error_page = False
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "html":
            self.lang = attrs.get("lang", "")
        if tag == "main":
            self.main_count += 1
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonicals.append(attrs.get("href"))
        if tag == "meta" and attrs.get("name") == "robots":
            self.robots = attrs.get("content", "")
        if tag == "body":
            self.error_page = attrs.get("data-variana-error") == "404"


def document_errors(source, expected_path, status):
    page = Document(source)
    errors = []
    if not page.lang:
        errors.append("missing document language")
    if page.main_count != 1:
        errors.append("expected exactly one main landmark")
    if status == 404:
        if not page.error_page:
            errors.append("custom Variana 404 not served")
        if "noindex" not in page.robots.lower():
            errors.append("404 must not be indexed")
    elif page.error_page or page.canonicals != [ORIGIN + ('/samenwerken/' if expected_path == '/tarieven/' else expected_path)]:
        errors.append("unexpected page or canonical URL")
    return errors


def local_check():
    errors = []
    for path in ("/", "/voor-wie/", "/samenwerken/", "/tarieven/"):
        file = SITE / path.strip("/") / "index.html"
        errors.extend(f"{path}: {msg}" for msg in document_errors(
            file.read_text(encoding="utf-8"), path, 200))
    errors.extend(f"404.html: {msg}" for msg in document_errors(
        (SITE / "404.html").read_text(encoding="utf-8"), "", 404))
    print(json.dumps({"local_errors": errors}, ensure_ascii=False))
    return bool(errors)


def probe(url, expected_path, expected_status):
    req = Request(url, headers={
        "User-Agent": "Variana-Publicatiecontrole/1.0",
        "Cache-Control": "no-cache",
    })
    for attempt in range(3):
        try:
            try:
                response = urlopen(req, timeout=15)
            except HTTPError as exc:
                response = exc
            with response:
                status = response.code
                effective = response.geturl()
                content_type = response.headers.get("Content-Type", "")
                charset = response.headers.get_content_charset() or "utf-8"
                body = response.read(2_000_000).decode(charset, errors="replace")
                headers = {name: response.headers.get(name) for name in SECURITY_HEADERS}
            errors = []
            if status != expected_status:
                errors.append(f"expected HTTP {expected_status}, received {status}")
            if urlsplit(effective).scheme != "https" or urlsplit(effective).hostname != "variana.nl":
                errors.append("final URL is not on the canonical HTTPS domain")
            if expected_path and urlsplit(effective).path != expected_path:
                errors.append("unexpected final path")
            if "text/html" not in content_type.lower():
                errors.append("response is not HTML")
            errors.extend(document_errors(body, expected_path, expected_status))
            result = {"url": url, "effective_url": effective, "status": status,
                      "errors": errors, "security_headers": headers}
        except (URLError, TimeoutError, OSError, ValueError, LookupError) as exc:
            result = {"url": url, "errors": [str(exc)]}
        if not result["errors"]:
            return result
        if attempt < 2:
            time.sleep(3 * (attempt + 1))
    return result


def live_check():
    token = os.environ.get("GITHUB_RUN_ID", "manual")
    checks = [
        (ORIGIN + "/", "/", 200, True),
        (ORIGIN + "/voor-wie/", "/voor-wie/", 200, True),
        (ORIGIN + "/voor-wie/?publicatiecontrole=" + token, "/voor-wie/", 200, True),
        (ORIGIN + "/samenwerken/", "/samenwerken/", 200, True),
        (ORIGIN + "/tarieven/", "/tarieven/", 200, True),
        ("https://www.variana.nl/voor-wie/", "/voor-wie/", 200, False),
        (ORIGIN + "/__variana_404_controle_" + token + "/", "", 404, True),
    ]
    failed = False
    for url, path, status, required in checks:
        result = probe(url, path, status)
        result["required"] = required
        print(json.dumps(result, ensure_ascii=False), flush=True)
        if result["errors"]:
            failed |= required
            level = "error" if required else "warning"
            print(f"::{level}::Publicatiecontrole mislukt: {url}", flush=True)
    return failed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local", action="store_true", help="check generated files before deployment")
    args = parser.parse_args()
    raise SystemExit(local_check() if args.local else live_check())
