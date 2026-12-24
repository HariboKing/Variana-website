"""Knowledge navigation and publication registry. Planned topics never emit pages."""
import html
import json
import re

from development_route import article_route, load_route, plan_phase_overview, role_labels, route_index, route_sidebar, service_route

esc = html.escape


def load_knowledge(base, pages):
    data = json.loads((base / 'kennisbank.json').read_text(encoding='utf-8'))
    categories = {c['id']: c for c in data['categories']}
    if len(categories) != len(data['categories']):
        raise ValueError('Duplicate knowledge category')
    articles = {a['id']: a for a in data['articles']}
    planned = {a['id']: a for a in data['planned']}
    if len(articles) != len(data['articles']) or len(planned) != len(data['planned']) or articles.keys() & planned.keys():
        raise ValueError('Duplicate knowledge topic')
    urls = set()
    for service in data['services'].values():
        if service['file'] not in pages:
            raise ValueError('Unknown commercial page')
    for category in categories.values():
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', category['id']) or category['service'] not in data['services']:
            raise ValueError('Invalid knowledge category')
        if any(c not in categories for c in category.get('relatedCategories', [])):
            raise ValueError('Unknown related category')
    for article in [*articles.values(), *planned.values()]:
        if article['category'] not in categories or article['status'] not in ('published', 'draft', 'planned'):
            raise ValueError('Invalid knowledge topic')
        for related in article.get('related', []):
            if related not in articles and related not in planned:
                raise ValueError('Unknown related article')
        if any(service not in data['services'] for service in article.get('services', [])):
            raise ValueError('Unknown article service')
        if article['status'] == 'published':
            file = article['file']
            if file not in pages or not pages[file].get('body_file') or not (base / pages[file]['body_file']).is_file():
                raise ValueError('Published article needs a real source file and page metadata')
            body = (base / pages[file]['body_file']).read_text(encoding='utf-8').strip()
            if not re.search(r'<article\b', body) or not re.search(r'<h1\b', body):
                raise ValueError('Published article needs article content and an H1')
            url = pages[file].get('url', '/' + file[:-5] + '/')
        else:
            url = article.get('proposedUrl')
        if url:
            if url in urls or not re.fullmatch(r'/(?:[a-z0-9-]+/)+', url):
                raise ValueError('Duplicate or invalid knowledge URL')
            urls.add(url)
    owners = {}
    for group in data['intentGroups']:
        kind, target = group['target'].split(':', 1)
        if target not in {'service': data['services'], 'article': articles, 'planned': planned}.get(kind, {}):
            raise ValueError('Unknown search-intent destination')
        for keyword in group['keywords']:
            term = keyword.casefold().strip()
            if term in owners:
                raise ValueError('Search intent has more than one owner: ' + keyword)
            owners[term] = group['target']
    load_route(data)
    return data


def category_file(category):
    return 'kennisbank-' + category['id'] + '.html'


def published(data, category=None):
    return [a for a in data['articles'] if a['status'] == 'published' and (category is None or a['category'] == category)]


def sidebar(data, active_category=None, active_article=None):
    groups = []
    for category in data['categories']:
        items = published(data, category['id'])
        links = f'<a aria-label="Bekijk dit onderwerp · {esc(category["label"], quote=True)}" href="{category_file(category)}"' + (' aria-current="page"' if active_category == category['id'] and not active_article else '') + '>Bekijk dit onderwerp</a>'
        for article in items:
            links += f'<a href="{esc(article["file"], quote=True)}"' + (' aria-current="page"' if active_article == article['id'] else '') + f'>{esc(article["label"])}</a>'
        count = str(len(items)) if items else '—'
        groups.append('<details class="knowledge-category"' + (' open' if active_category == category['id'] else '') + f'><summary><span>{esc(category["label"])}</span><small aria-label="Gepubliceerde artikelen">{count}</small></summary><div>{links}</div></details>')
    return '<aside class="knowledge-sidebar"><details class="knowledge-navigation" open><summary>Onderwerpen</summary><script>if(window.matchMedia("(max-width: 800px)").matches)document.currentScript.parentElement.open=false;</script><nav aria-label="Kennisbankonderwerpen"><a class="knowledge-all" href="kennisbank.html">Alle onderwerpen</a>' + route_sidebar(data) + ''.join(groups) + '</nav></details></aside>'


def breadcrumb(items):
    parts = ['<a href="index.html">Home</a>', '<a href="kennisbank.html">Kennisbank</a>']
    for label, file in items:
        parts.append(f'<a href="{esc(file, quote=True)}">{esc(label)}</a>' if file else f'<span aria-current="page">{esc(label)}</span>')
    return '<nav class="breadcrumb" aria-label="Broodkruimel">' + '<span aria-hidden="true"> / </span>'.join(parts) + '</nav>'


def article_cards(data, items, searchable=False):
    if not items:
        return '<div class="knowledge-empty"><h2>Dit onderwerp wordt aangevuld.</h2><p>Er zijn binnen dit onderwerp nog geen artikelen gepubliceerd. Je kunt ondertussen de andere onderwerpen verkennen of een passende dienst bekijken.</p><a class="text-link" href="kennisbank.html">Bekijk alle onderwerpen</a></div>'
    categories = {c['id']: c for c in data['categories']}
    cards = []
    for item in items:
        category = categories[item['category']]
        search_attr = ' data-knowledge-article' if searchable else ''
        roles = ' · '.join(f'<span>{esc(role)}</span>' for role in role_labels(data, item['id']))
        function = f'<p class="knowledge-article-function">{roles}</p>' if roles else ''
        cards.append(f'<article class="knowledge-article-card"{search_attr}><p class="knowledge-category-label">{esc(category["label"])}</p><h3><a href="{esc(item["file"], quote=True)}">{esc(item["label"])}</a></h3>{function}<p>{esc(item["summary"])}</p><a class="text-link" aria-label="Lees het artikel · {esc(item["label"], quote=True)}" href="{esc(item["file"], quote=True)}">Lees het artikel</a></article>')
    return '<div class="knowledge-articles">' + ''.join(cards) + '</div>'


def services(data, service_ids=None):
    selected = service_ids or list(data['services'])
    links = ''.join(f'<a class="text-link" href="{data["services"][key]["file"]}">{esc(data["services"][key]["label"])}</a>' for key in selected)
    return '<section class="knowledge-services" aria-label="Van kennis naar uitwerking"><h2>Van kennis naar uitwerking.</h2><p>Laat je vraag onderzoeken of uitwerken in een passende dienst.</p><div class="button-row">' + links + '</div></section>'


def knowledge_pages(data):
    cards = ''.join(f'<a class="knowledge-topic-card" href="{category_file(c)}"><h3>{esc(c["label"])}</h3><p>{esc(c["description"])}</p><span>' + ('Bekijk de artikelen' if published(data,c['id']) else 'Wordt aangevuld') + '</span></a>' for c in data['categories'])
    root = '<section class="page-intro container"><p class="eyebrow">Variana Kennisbank</p><h1>Ontwikkel je onderneming stap voor stap</h1><p class="lead">Onderzoek en beslis in negen fasen. Vind praktische stappen, verdieping, toetsen en hulpmiddelen voor je bedrijfsplan.</p></section>'
    root += '<div class="container knowledge-layout knowledge-index-layout">' + sidebar(data) + '<div class="knowledge-main">' + route_index(data) + '<section aria-labelledby="knowledge-topics"><h2 id="knowledge-topics">Verken de onderwerpen.</h2><div class="knowledge-topics">' + cards + '</div></section>'
    root += '<section class="knowledge-library" aria-labelledby="knowledge-library-title"><h2 id="knowledge-library-title">Lees de beschikbare artikelen.</h2><div class="knowledge-search" hidden><label for="knowledge-search">Zoek in de kennisbank</label><input id="knowledge-search" type="search" placeholder="Zoek op onderwerp of vraag" autocomplete="off" aria-controls="knowledge-results"></div><div id="knowledge-results">' + article_cards(data,published(data),True) + '</div><p data-knowledge-empty hidden role="status">Geen artikelen gevonden. Probeer een ander zoekwoord of kies een onderwerp.</p></section>'
    root += services(data) + '</div></div>'
    result = {'kennisbank.html': {'title':'Kennisbank | Ontwikkelroute voor bedrijfsplannen en marktonderzoek | Variana','description':'Doorloop negen fasen van bedrijfsidee tot bedrijfsplan. Vind kennisbankartikelen over marktonderzoek, strategie, realisatie, financiën en advies.','body':root,'knowledge':{'kind':'index'}}}
    for category in data['categories']:
        file = category_file(category)
        items = published(data, category['id'])
        intro = '<section class="page-intro container">' + breadcrumb([(category['label'], None)]) + f'<p class="eyebrow">Variana Kennisbank</p><h1>{esc(category["label"])}</h1><p class="lead">{esc(category["description"])}</p></section>'
        listing = '<h2>Artikelen binnen dit onderwerp.</h2>' + article_cards(data,items) if items else article_cards(data,items)
        if items and category.get('articleGroups'):
            by_id = {article['id']: article for article in items}
            groups = []
            for group in category['articleGroups']:
                members = [by_id.pop(article_id) for article_id in group['articles'] if article_id in by_id]
                if members:
                    groups.append(f'<section class="knowledge-related"><h2>{esc(group["label"])}</h2>{article_cards(data,members)}</section>')
            if by_id:
                groups.append('<section><h2>Meer artikelen</h2>'+article_cards(data,by_id.values())+'</section>')
            listing = ''.join(groups)
        related = [c for c in data['categories'] if c['id'] in category.get('relatedCategories', [])]
        related_links = ''.join(f'<a class="text-link" href="{category_file(c)}">{esc(c["label"])}</a>' for c in related)
        body = intro + '<div class="container knowledge-layout">' + sidebar(data, category['id']) + '<div class="knowledge-main">' + listing + '<section class="knowledge-related"><h2>Gerelateerde onderwerpen.</h2><div class="button-row">' + related_links + '</div></section>' + services(data,[category['service']]) + '</div></div>'
        result[file] = {'title':category.get('title',category['label']+' | Variana Kennisbank'),'description':category.get('metaDescription',category['description']+' Verken het onderwerp in de Variana Kennisbank en vind de passende dienstverlening.'),'url':'/kennisbank/'+category['id']+'/','body':body,'indexable':bool(items),'knowledge':{'kind':'category','category':category['id']}}
    return result


def configure_pages(data, pages):
    result = dict(pages)
    for article in data['articles']:
        if article['status'] != 'published':
            result.pop(article.get('file'), None)
    result.update(knowledge_pages(data))
    for article in published(data):
        result[article['file']] = dict(result[article['file']], knowledge={'kind':'article', 'category':article['category'], 'article':article['id']})
    return result


def decorate_article(body, article, data):
    category = next(c for c in data['categories'] if c['id'] == article['category'])
    trail = breadcrumb([(category['label'], category_file(category)), (article['label'], None)])
    body = re.sub(r'<nav class="breadcrumb".*?</nav>', trail, body, count=1, flags=re.S)
    related = [a for a in published(data) if a['id'] in article.get('related', [])]
    extra = '<section class="knowledge-related"><h2>Lees ook.</h2>' + article_cards(data,related) + '</section>' if related else ''
    body = body.replace('</section>', '<p class="development-article-link"><a href="#article-route-title">Bekijk invoer, resultaat en vervolgstappen</a></p></section>', 1)
    if article['id'] == 'ondernemingsplan-maken':
        body = body.replace('</section>', '</section>' + plan_phase_overview(data, article['id']), 1)
    return '<div class="container knowledge-layout knowledge-article-layout">' + sidebar(data,category['id'],article['id']) + '<div class="knowledge-main">' + body + article_route(data, article) + extra + services(data,article.get('services')) + '</div></div>'


def service_knowledge(data, filename):
    service_id = next((key for key, s in data['services'].items() if s['file'] == filename), None)
    if not service_id:
        return ''
    return '<div class="knowledge-service-reading">' + service_route(data, service_id) + '</div>'


def knowledge_schema(page, data, routes):
    info = page.get('knowledge')
    if not info:
        return []
    origin = 'https://variana.nl'
    crumbs = [('Home', '/'), ('Kennisbank', routes['kennisbank.html'])]
    if info.get('category'):
        category = next(c for c in data['categories'] if c['id'] == info['category'])
        crumbs.append((category['label'], routes[category_file(category)]))
    if info.get('article'):
        article = next(a for a in data['articles'] if a['id'] == info['article'])
        crumbs.append((article['label'], routes[article['file']]))
    return [{'@context':'https://schema.org','@type':'BreadcrumbList','itemListElement':[{'@type':'ListItem','position':i+1,'name':label,'item':origin+url} for i,(label,url) in enumerate(crumbs)]}]
