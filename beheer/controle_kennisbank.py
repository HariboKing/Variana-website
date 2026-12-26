"""Publication and structure checks: no invented or empty article pages."""
from copy import deepcopy
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urljoin
import json
import unittest
import xml.etree.ElementTree as ET
from knowledge_renderer import load_knowledge, configure_pages, knowledge_pages, sidebar
from url_renderer import page_url_map

BASE = Path(__file__).resolve().parent
SITE = BASE.parent
SOURCES = json.loads((BASE/'pages.json').read_text(encoding='utf-8'))
DATA = load_knowledge(BASE,SOURCES)
PAGES = configure_pages(DATA,SOURCES)
ROUTES = page_url_map(PAGES)


class LinkNames(HTMLParser):
    """Collect static link names, including links inside collapsed menus."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.anchor = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'a' and attrs.get('href'):
            self.anchor = (attrs, [])
        elif tag == 'img' and self.anchor:
            self.anchor[1].append(attrs.get('alt', ''))

    def handle_data(self, data):
        if self.anchor:
            self.anchor[1].append(data)

    def handle_endtag(self, tag):
        if tag == 'a' and self.anchor:
            attrs, text = self.anchor
            if not attrs.get('aria-labelledby'):
                name = attrs.get('aria-label') or ' '.join(text)
                name = ' '.join(name.split()).casefold()
                if name:
                    self.links.append((name, attrs['href']))
            self.anchor = None


class KnowledgeArchitecture(unittest.TestCase):
    def test_distinct_link_destinations_have_distinguishable_names(self):
        services = {service['file'] for service in DATA['services'].values()}
        for file, page in PAGES.items():
            if not page.get('knowledge') and file not in services:
                continue
            with self.subTest(page=file):
                route = ROUTES[file]
                origin = 'https://variana.nl' + route
                parser = LinkNames()
                parser.feed((SITE/route.strip('/')/'index.html').read_text(encoding='utf-8'))
                destinations = {}
                for name, href in parser.links:
                    destinations.setdefault(name, set()).add(urljoin(origin, href))
                ambiguous = {name: sorted(targets) for name, targets in destinations.items() if len(targets) > 1}
                self.assertFalse(ambiguous, f'Ambiguous accessible link names: {ambiguous}')


    def test_all_eight_categories_and_existing_articles_are_reachable(self):
        self.assertEqual(len(DATA['categories']),8)
        root=(SITE/'kennisbank/index.html').read_text(encoding='utf-8')
        for category in DATA['categories']:
            path='/kennisbank/'+category['id']+'/'
            self.assertIn('href="'+path+'"',root)
            page=(SITE/path.strip('/')/'index.html').read_text(encoding='utf-8')
            self.assertIn('href="../../assets/css/knowledge.css?',page)
            self.assertIn('BreadcrumbList',page)
        for article in DATA['articles']:
            if article['status']=='published':
                category = (SITE/'kennisbank'/article['category']/'index.html').read_text(encoding='utf-8')
                self.assertIn(f'href="{ROUTES[article["file"]]}"',category)
                source=(SITE/article['file']).read_text(encoding='utf-8')
                self.assertIn('knowledge-sidebar',source)
                self.assertIn('aria-current="page"',source)

    def test_planned_topics_create_no_html_navigation_links_or_sitemap_entries(self):
        root=(SITE/'kennisbank/index.html').read_text(encoding='utf-8')
        sitemap=(SITE/'sitemap.xml').read_text(encoding='utf-8')
        for topic in DATA['planned']:
            self.assertNotIn(topic['proposedUrl'],root)
            self.assertNotIn(topic['proposedUrl'],sitemap)
            self.assertFalse((SITE/topic['proposedUrl'].strip('/')/'index.html').exists())

    def test_empty_categories_are_noindex_and_omitted_from_sitemap(self):
        locations={n.text for n in ET.parse(SITE/'sitemap.xml').findall('.//{http://www.sitemaps.org/schemas/sitemap/0.9}loc')}
        for filename,page in PAGES.items():
            rendered=(SITE/ROUTES[filename].strip('/')/'index.html').read_text(encoding='utf-8')
            if not page.get('indexable',True):
                self.assertIn('content="noindex, follow"',rendered)
                self.assertNotIn('https://variana.nl'+ROUTES[filename],locations)
            else:
                self.assertIn('https://variana.nl'+ROUTES[filename],locations)

    def test_publishing_updates_category_visibility_and_suppresses_unpublished_relations(self):
        changed=deepcopy(DATA)
        target=changed['categories'][0]['id']
        # Isolate a category so this test stays valid as real articles are added.
        for existing in changed['articles']:
            if existing['category']==target:
                existing['status']='draft'
        first=changed['articles'][0]
        first['category']=target
        first['related'].append(changed['planned'][0]['id'])
        hubs=knowledge_pages(changed)
        self.assertTrue(hubs['kennisbank-'+target+'.html']['indexable'])
        self.assertIn(first['label'],hubs['kennisbank-'+target+'.html']['body'])
        first['status']='draft'
        configured=configure_pages(changed,SOURCES)
        self.assertNotIn(first['file'],configured)
        self.assertNotIn(first['label'],sidebar(changed))
        self.assertFalse(configured['kennisbank-'+target+'.html']['indexable'])

    def test_service_destinations_are_canonical_existing_pages(self):
        for group in DATA['intentGroups']:
            if group['intent']=='commercial':
                kind,target=group['target'].split(':')
                self.assertEqual(kind,'service')
                self.assertIn(DATA['services'][target]['file'],SOURCES)
        for service in DATA['services'].values():
            html=(SITE/service['file']).read_text(encoding='utf-8')
            self.assertIn('knowledge-service-reading',html)

    def test_actual_hierarchies_are_in_structured_breadcrumbs(self):
        from knowledge_renderer import knowledge_schema
        for file in [a['file'] for a in DATA['articles'] if a['status']=='published']:
            trail=knowledge_schema(PAGES[file],DATA,ROUTES)[0]['itemListElement']
            self.assertEqual(len(trail),4)
            self.assertEqual([i['position'] for i in trail],[1,2,3,4])
            self.assertEqual(trail[-1]['item'],'https://variana.nl'+ROUTES[file])
            self.assertIn('/kennisbank/',trail[-2]['item'])

    def test_development_route_connects_landing_pages_and_article_contexts(self):
        def clean_page(file):
            return (SITE/ROUTES[file].strip('/')/'index.html').read_text(encoding='utf-8')

        index = clean_page('kennisbank.html')
        articles = {a['id']: a for a in DATA['articles'] if a['status'] == 'published'}
        route = DATA['developmentRoute']
        for target in ('/bedrijfsplan/#ontwikkelroute', '/analyse/#fase-markt', '/adviesrapport/#adviesroute'):
            self.assertIn(f'href="{target}"', index)
        for phase in route['phases']:
            service = phase['service']
            overview = clean_page(DATA['services'][service]['file'])
            self.assertIn(f'id="fase-{phase["id"]}"', overview)
            for step in phase['steps']:
                file = articles[step['article']]['file']
                self.assertIn(f'href="{ROUTES[file]}', overview)
                self.assertIn(f'id="stap-{step["id"]}"', clean_page(file))
        for article in articles.values():
            self.assertIn('id="article-route-title"', clean_page(article['file']))

    def test_market_phase_uses_the_same_registered_articles_on_both_landing_pages(self):
        plan = (SITE/'bedrijfsplan/index.html').read_text(encoding='utf-8')
        market = (SITE/'analyse/index.html').read_text(encoding='utf-8')

        def panel(page, phase):
            return page.split(f'id="fase-{phase}"', 1)[1].split('</details>', 1)[0]

        previous = panel(plan, 'haalbaarheid')
        plan_market = panel(plan, 'markt')
        full = panel(market, 'markt')
        self.assertLess(plan.index('id="fase-haalbaarheid"'), plan.index('id="fase-markt"'))
        self.assertLess(plan.index('id="fase-markt"'), plan.index('id="fase-strategie"'))
        for content in (previous, plan_market):
            self.assertIn('href="/analyse/#fase-markt"', content)
        self.assertIn('href="#fase-markt">Marktanalyses', plan)
        self.assertIn('class="button secondary" href="/analyse/#fase-markt">Bekijk het analysepakket', plan_market)
        market_phase = next(phase for phase in DATA['developmentRoute']['phases'] if phase['id'] == 'markt')
        article_files = {a['id']: a['file'] for a in DATA['articles']}
        for content in (plan_market, full):
            self.assertIn('>04</span> <span>Marktanalyses</span>', content)
            self.assertIn('<strong>Resultaat</strong>', content)
            self.assertIn('href="/bedrijfsplan/#fase-strategie"', content)
            steps = content.split('<ol class="development-steps">', 1)[1].split('</ol>', 1)[0]
            position = 0
            for item in market_phase['steps']:
                canonical = ROUTES[article_files[item['article']]]
                position = steps.index(f'href="{canonical}', position) + len(canonical)
            support = content.split('<h4>Verdieping, hulpmiddelen en toetsen</h4>', 1)[1].split('</ul>', 1)[0]
            for item in market_phase['support']:
                self.assertIn(f'href="{ROUTES[article_files[item["article"]]]}"', support)


    def test_journey_has_ten_independent_indexed_phase_pages(self):
        phases = DATA['developmentRoute']['phases']
        self.assertEqual(len(phases), 10)
        self.assertEqual(len({phase['slug'] for phase in phases}), 10)
        self.assertEqual([phase['id'] for phase in phases][3], 'markt')
        self.assertEqual(len([a for a in DATA['articles'] if a['status']=='published']), 79)
        journey = '/kennisbank/leer-en-ontwikkelroute/'
        hub = (SITE/journey.strip('/')/'index.html').read_text(encoding='utf-8')
        for index, phase in enumerate(phases):
            path = journey + phase['slug'] + '/'
            rendered = (SITE/path.strip('/')/'index.html').read_text(encoding='utf-8')
            self.assertIn(f'href="{path}"', hub)
            self.assertIn(f'href="https://variana.nl{path}"', rendered)
            self.assertIn('id="fasestappen"', rendered)
            self.assertIn('data-journey-count', rendered)
            if index < len(phases)-1:
                self.assertIn(f'href="{journey}{phases[index + 1]["slug"]}/"', rendered)

    def test_article_entry_links_contexts_and_search_index(self):
        import re
        articles = [a for a in DATA['articles'] if a['status']=='published']
        indexed = json.loads((SITE/'assets/js/knowledge-search-index.json').read_text(encoding='utf-8'))
        self.assertEqual({a['path'] for a in indexed}, {ROUTES[a['file']] for a in articles})
        for article in articles:
            rendered = (SITE/ROUTES[article['file']].strip('/')/'index.html').read_text(encoding='utf-8')
            self.assertIn('class="journey-sidebar"', rendered)
            self.assertIn(f'data-journey-mark="{article["id"]}"', rendered)
            for label in ('Begrijpen en leren','Direct zelf toepassen'):
                target = re.search(r'href="#([^"]+)">' + label + '</a>', rendered)
                self.assertIsNotNone(target, article['id'])
                self.assertIn(f'id="{target[1]}"', rendered)
        for phase in DATA['developmentRoute']['phases']:
            path = '/kennisbank/leer-en-ontwikkelroute/' + phase['slug'] + '/'
            rendered = (SITE/path.strip('/')/'index.html').read_text(encoding='utf-8')
            for match in re.finditer(r'href="(/kennisbank/[^"#]+)/(#(?:stap|bij)-[^"]+)"', rendered):
                route, anchor = match.groups()
                linked = (SITE/route.strip('/')/'index.html').read_text(encoding='utf-8')
                self.assertIn('id="'+anchor[1:]+'"',linked)


if __name__=='__main__':
    unittest.main(verbosity=2)
