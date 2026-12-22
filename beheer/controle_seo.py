"""Check the built public pages, their local links and SEO discovery files."""
import argparse
from knowledge_renderer import load_knowledge, configure_pages
from url_renderer import page_url_map
from collections import Counter
from html.parser import HTMLParser
import json
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET

SITE = Path(__file__).resolve().parent.parent
ORIGIN = 'https://variana.nl'


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.ids, self.links, self.images, self.meta, self.canonicals = [], [], [], {}, []
        self.h1 = 0
        self.title = ''
        self.in_title = False
        self.feed(path.read_text(encoding='utf-8'))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get('id'):
            self.ids.append(a['id'])
        if tag == 'h1':
            self.h1 += 1
        if tag == 'title':
            self.in_title = True
        if tag == 'meta':
            self.meta[a.get('name', a.get('property', ''))] = a.get('content', '')
        if tag == 'link' and a.get('rel') == 'canonical':
            self.canonicals.append(a.get('href'))
        if tag == 'img':
            self.images.append(a)
        for attr in ('href', 'src', 'poster'):
            if a.get(attr):
                self.links.append(a[attr])

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def audit():
    sources = json.loads((SITE / 'beheer/pages.json').read_text(encoding='utf-8'))
    knowledge = load_knowledge(SITE / 'beheer', sources)
    sources = configure_pages(knowledge, sources)
    url_map = page_url_map(sources)
    routes = [url_map[name] for name in sources]
    indexed_routes = [url_map[name] for name, page in sources.items() if page.get('indexable', True)]
    cache, errors, warnings = {}, [], []

    def parse(path):
        if path not in cache:
            cache[path] = Page(path)
        return cache[path]

    titles, descriptions = [], []
    for route in routes:
        file = SITE / route.lstrip('/') / 'index.html'
        page = parse(file)
        titles.append(page.title)
        descriptions.append(page.meta.get('description'))
        if page.h1 != 1:
            errors.append(f'{route}: expected one H1, found {page.h1}')
        if not page.title or not page.meta.get('description'):
            errors.append(f'{route}: missing title or description')
        if page.canonicals != [ORIGIN + route]:
            errors.append(f'{route}: canonical does not match the clean URL')
        if not page.meta.get('og:image'):
            errors.append(f'{route}: missing social preview image')
        if [key for key, count in Counter(page.ids).items() if count > 1]:
            errors.append(f'{route}: duplicate element IDs')
        for img in page.images:
            if 'alt' not in img or not img.get('width') or not img.get('height'):
                errors.append(f'{route}: image lacks alternative text or dimensions: {img.get("src")}')
        for raw in page.links:
            url = urlsplit(urljoin(ORIGIN + route, raw))
            if url.scheme not in ('http', 'https') or url.netloc != 'variana.nl':
                continue
            target = SITE / unquote(url.path).lstrip('/')
            if url.path.endswith('/'):
                target /= 'index.html'
            if not target.is_file():
                errors.append(f'{route}: missing local target: {raw}')
            elif url.fragment and target.suffix == '.html' and unquote(url.fragment) not in parse(target).ids:
                errors.append(f'{route}: missing anchor: {raw}')
    if len(set(titles)) != len(titles) or len(set(descriptions)) != len(descriptions):
        errors.append('Public page titles and descriptions must be unique')
    sitemap = SITE / 'sitemap.xml'
    if not sitemap.is_file():
        errors.append('Missing sitemap.xml')
    else:
        found = [node.text for node in ET.parse(sitemap).findall('.//{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
        if set(found) != {ORIGIN + route for route in indexed_routes} or len(found) != len(indexed_routes):
            errors.append('Sitemap does not match the canonical public routes')
    robots = SITE / 'robots.txt'
    if not robots.is_file() or 'Sitemap: ' + ORIGIN + '/sitemap.xml' not in robots.read_text(encoding='utf-8'):
        errors.append('robots.txt lacks the sitemap reference')
    return {'pages': len(routes), 'errors': sorted(set(errors)), 'warnings': warnings}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--report')
    args = parser.parse_args()
    result = audit()
    if args.report:
        Path(args.report).write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(bool(result['errors']))
