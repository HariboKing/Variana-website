"""Publication and structure checks: no invented or empty article pages."""
from copy import deepcopy
from pathlib import Path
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


class KnowledgeArchitecture(unittest.TestCase):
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
                self.assertIn(article['label'],root)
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

    def test_market_phase_links_the_business_plan_route_without_copying_the_research(self):
        plan = (SITE/'bedrijfsplan/index.html').read_text(encoding='utf-8')
        market = (SITE/'analyse/index.html').read_text(encoding='utf-8')

        def panel(page, phase):
            return page.split(f'id="fase-{phase}"', 1)[1].split('</details>', 1)[0]

        previous = panel(plan, 'haalbaarheid')
        summary = panel(plan, 'markt')
        full = panel(market, 'markt')
        self.assertLess(plan.index('id="fase-haalbaarheid"'), plan.index('id="fase-markt"'))
        self.assertLess(plan.index('id="fase-markt"'), plan.index('id="fase-strategie"'))
        for content in (previous, summary):
            self.assertIn('href="/analyse/#fase-markt"', content)
        self.assertIn('>04</span> <span>Marktanalyses</span>', summary)
        self.assertIn('<strong>Resultaat</strong>', summary)
        self.assertNotIn('class="development-steps"', summary)
        self.assertIn('class="development-steps"', full)
        self.assertIn('href="/bedrijfsplan/#fase-strategie"', full)


if __name__=='__main__':
    unittest.main(verbosity=2)
