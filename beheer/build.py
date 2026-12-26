"""Build the static Variana website. No packages or internet required.

In the delivered site: python beheer/build.py
Edit page fragments in beheer/paginas; metadata is in beheer/pages.json. The shared layout is here.
"""
from pathlib import Path
import json
import html
import hashlib
from research_renderer import load_research, render_explorer, render_teaser
from application_renderer import render_application_matcher, load_application_routes
from url_renderer import page_url_map, render_clean_page, examples_redirect
from report_renderer import render_report_reader
from seo_renderer import seo_head, write_discovery_files
from knowledge_journey import write_search_index
from knowledge_renderer import load_knowledge, configure_pages, decorate_article, service_knowledge, knowledge_schema

BASE = Path(__file__).resolve().parent
SITE = BASE.parent if BASE.name == 'beheer' else BASE.parent / 'outputs' / 'variana-website'
SITE.mkdir(parents=True, exist_ok=True)
pages = json.loads((BASE/'pages.json').read_text(encoding='utf-8'))
knowledge = load_knowledge(BASE, pages)
pages = configure_pages(knowledge, pages)
knowledge_articles = {a['file']: a for a in knowledge['articles'] if a['status'] == 'published'}
for filename, article in knowledge_articles.items():
    pages[filename]['knowledge'] = {'kind':'article', 'category':article['category'], 'article':article['id']}
language_config = json.loads((BASE / 'talen.json').read_text(encoding='utf-8'))
language_codes = [item['code'] for item in language_config['languages']]
if len(set(language_codes)) != len(language_codes) or language_config['default'] not in language_codes:
    raise ValueError('Invalid or duplicate language codes')

url_map = page_url_map(pages)
write_search_index(SITE, BASE, knowledge, pages, url_map)
knowledge_search_version = hashlib.sha256((SITE/'assets/js/knowledge-search-index.json').read_bytes()).hexdigest()[:12]
url_helper_version = hashlib.sha256((SITE/'assets/js/page-urls.js').read_bytes()).hexdigest()[:12]

def propositions():
    return '''<div class="proposition-grid" aria-label="Variana als dienst en als software"><article class="proposition-card is-service"><p class="eyebrow">Variana als dienst</p><h3>Laat je vraag uitwerken.</h3><span class="product-status">Nu beschikbaar</span><p>Laat analyses, adviesrapporten en blauwdrukken uitvoeren, afgestemd op het besluit dat je voorbereidt.</p><a class="text-link" href="toepassingen.html">Ontdek de dienstverlening</a></article><article class="proposition-card is-software"><p class="eyebrow">Variana als software</p><h3>Werk straks zelfstandig.</h3><span class="product-status">In ontwikkeling</span><p>De zelfstandige onderzoeksomgeving voor analyses, organisatieblauwdrukken en strategische uitwerkingen.</p><a class="text-link" href="software.html">Ontdek Variana Desktop</a></article></div>'''

nav_items = [('hoe-het-werkt.html','Hoe het werkt'),('software.html','Software'),('kennisbank.html','Kennisbank'),('voor-wie.html','Voor wie'),('samenwerken.html#tarieven','Tarieven'),('contact.html','Contact')]

BRAND_TAGLINE = 'Virtual Assistant for Research, Intelligence And Navigational Advice'

def brand(is_header=False):
    attrs = ' aria-label="Variana, naar home" aria-describedby="header-brand-tagline"' if is_header else ''
    tagline_id = ' id="header-brand-tagline"' if is_header else ''
    return f'<a class="brand" href="index.html"{attrs}><img src="assets/images/variana-mark-small.webp" alt="" width="38" height="38"><span class="brand-name">VARIANA</span><em class="brand-tagline" lang="en"{tagline_id}>{BRAND_TAGLINE}</em></a>'

def language_switch():
    flags = {'nl': '<svg width="21" height="14" viewBox="0 0 21 14" aria-hidden="true"><path fill="#ae1c28" d="M0 0h21v4.67H0z"/><path fill="#fff" d="M0 4.67h21v4.66H0z"/><path fill="#21468b" d="M0 9.33h21V14H0z"/></svg>', 'gb': '<svg width="21" height="14" viewBox="0 0 60 40" aria-hidden="true"><path fill="#012169" d="M0 0h60v40H0z"/><path stroke="#fff" stroke-width="8" d="m0 0 60 40m0-40L0 40"/><path stroke="#c8102e" stroke-width="3" d="m0 0 60 40m0-40L0 40"/><path stroke="#fff" stroke-width="13" d="M30 0v40M0 20h60"/><path stroke="#c8102e" stroke-width="7" d="M30 0v40M0 20h60"/></svg>'}
    buttons = []
    current_flag = ''
    for language in language_config['languages']:
        code = language['code']
        flag = flags.get(language.get('flag'), '<span aria-hidden="true">' + html.escape(language['short']) + '</span>')
        if code == language_config['default']:
            current_flag = flag
        catalog_attrs = ''
        if language.get('catalog'):
            catalog_file = (SITE / language['catalog']).resolve()
            if not catalog_file.is_relative_to((SITE / 'assets/i18n').resolve()) or not catalog_file.is_file():
                raise ValueError(f'Invalid language catalogue: {code}')
            version = hashlib.sha256(catalog_file.read_bytes()).hexdigest()[:12]
            catalog_attrs = f' data-language-catalog="{html.escape(language["catalog"], quote=True)}" data-language-version="{version}"'
        buttons.append(f'<button type="button" data-set-language="{html.escape(code, quote=True)}" data-language-label="{html.escape(language["label"], quote=True)}" data-language-locale="{html.escape(language["locale"], quote=True)}"{catalog_attrs} aria-pressed="{str(code == language_config["default"]).lower()}" lang="{html.escape(code, quote=True)}" disabled><span data-language-flag>{flag}</span><span>{html.escape(language["label"])}</span><span class="language-check" aria-hidden="true">✓</span></button>')
    return f'<details class="language-switch" data-language-switch data-i18n-skip><summary aria-label="Kies taal: Nederlands" title="Kies taal"><span class="language-current-flag" data-language-current data-language="{language_config["default"]}">{current_flag}</span><svg class="language-chevron" viewBox="0 0 8 5" aria-hidden="true"><path d="m1 1 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.3"/></svg></summary><div class="language-options" role="group" aria-label="Beschikbare talen">{"".join(buttons)}</div><span class="language-status" data-language-status role="status" aria-live="polite"></span></details>'

def theme_switch():
    sun = '<svg class="theme-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.8"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>'
    moon = '<svg class="theme-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.2 14.7A8.5 8.5 0 0 1 9.3 3.8a8.6 8.6 0 1 0 10.9 10.9Z"/></svg>'
    return f'<button type="button" class="theme-toggle" data-theme-toggle data-i18n-skip aria-label="Lichte weergave" title="Schakel naar lichte weergave" aria-pressed="false" hidden>{sun}{moon}</button>'

def header(filename):
    links = ''
    for url, label in nav_items:
        active = url.split('#')[0] == filename or (url == 'toepassingen.html' and filename in ['analyse.html','adviesrapport.html','bedrijfsplan.html']) or (url=='kennisbank.html' and filename.startswith(('kennis-', 'kennisbank-'))) or (url=='hoe-het-werkt.html' and filename in ['blauwdruk.html','specialistische-modules.html','strategie.html','analytische-verdieping.html','organisatieontwikkeling.html','marketing.html','evaluatie.html','samenhang.html']) or (url=='toepassingen.html' and filename=='plan-van-aanpak.html')
        links += f'<a href="{url}"'+(' aria-current="page"' if active else '')+f'>{label}</a>'
    return f'''<a class="skip-link" href="#main">Ga naar inhoud</a><header class="site-header"><div class="container nav-inner">{brand(is_header=True)}<button class="menu-toggle" type="button" aria-expanded="false" aria-controls="main-navigation"><span class="menu-lines" aria-hidden="true"></span><span class="menu-label">Menu</span></button><nav id="main-navigation" aria-label="Hoofdnavigatie">{links}<a class="button primary nav-cta" href="/casus/">Start met je idee of vraag</a></nav><div class="header-preferences">{language_switch()}{theme_switch()}</div></div></header>'''

def footer():
    return f'''<footer class="site-footer"><div class="container footer-grid"><div class="footer-brand">{brand()}<p>Onderzoek en uitwerkingen voor je volgende stap.</p><p>Variana · TWOC B.V.<br>(The Wind Of Change)</p></div><div><h2>Laat uitwerken</h2><a href="analyse.html">Marktanalyses</a><a href="bedrijfsplan.html">Blauwdrukken en bedrijfsplannen</a><a href="specialistische-modules.html">Specifieke vragen en modules</a></div><div><h2>Variana</h2><a href="contact.html">Kom in contact</a><a href="mailto:info@variana.nl">info@variana.nl</a><p class="footer-fact">KvK 54288509</p><p class="footer-fact">Btw-id NL858804335B01</p><div class="footer-legal"><a href="algemene-voorwaarden.html">Algemene voorwaarden</a><a href="privacyverklaring.html">Privacyverklaring</a></div><a href="cookieverklaring.html">Cookieverklaring</a><button type="button" class="footer-cookie-link" data-cookie-settings>Cookievoorkeuren</button></div><div><h2>Meer</h2><a href="kennisbank.html">Kennisbank</a><a href="https://www.linkedin.com/company/variana/" target="_blank" rel="noopener noreferrer">LinkedIn</a></div></div><div class="container footer-bottom"><span>© 2026 Variana</span><span>Onderzoek. Ontwikkeling. Besluitvorming.</span><span>Domburglaan 28 · 2554 AR Den Haag</span></div></footer>'''


def viewer():
    return '''<dialog id="image-viewer" class="image-viewer" aria-label="Vergrote productweergave"><div class="viewer-heading"><p id="viewer-caption">Productweergave van het prototype</p><div class="viewer-actions"><button type="button" data-viewer-zoom aria-pressed="false">Werkelijk formaat</button><button type="button" data-close-viewer>Sluiten <span aria-hidden="true">×</span></button></div></div><div class="viewer-image-stage" tabindex="0" aria-label="Vergrote afbeelding; bij werkelijk formaat kun je door de afbeelding scrollen"><img src="assets/images/variana-prototype-home.webp" alt="" width="1151" height="611"></div></dialog>'''

research_data=None
refresh_css_version=hashlib.sha256((SITE/'assets/css/site-refresh.css').read_bytes()).hexdigest()[:12]
privacy_js_version=hashlib.sha256((SITE/'assets/js/privacy.js').read_bytes()).hexdigest()[:12]
metrics_js_version=hashlib.sha256((SITE/'assets/js/metrics.js').read_bytes()).hexdigest()[:12]
style_version=hashlib.sha256((SITE/'assets/css/styles.css').read_bytes()).hexdigest()[:12]
main_version=hashlib.sha256((SITE/'assets/js/main.js').read_bytes()).hexdigest()[:12]
i18n_version=hashlib.sha256((SITE/'assets/js/i18n.js').read_bytes()).hexdigest()[:12]
catalog_version=hashlib.sha256((SITE/'assets/i18n/en.json').read_bytes()).hexdigest()[:12]

for filename, page in pages.items():
    source_body = page.get('body')
    if source_body is None:
        source_body = (BASE/page['body_file']).read_text(encoding='utf-8')
    body = source_body
    if filename in knowledge_articles:
        body = decorate_article(body, knowledge_articles[filename], knowledge)
    if '<!-- KNOWLEDGE_ROUTE -->' in body:
        body = body.replace('<!-- KNOWLEDGE_ROUTE -->', service_knowledge(knowledge, filename))
    if '<!-- RESEARCH_PREVIEW -->' in body:
        body = body.replace('<!-- RESEARCH_PREVIEW -->', render_teaser())
    if '<!-- RESEARCH_EXPLORER -->' in body:
        if research_data is None:
            research_data=load_research(BASE,SITE)
        body = body.replace('<!-- RESEARCH_EXPLORER -->', render_explorer(research_data))
    if '<!-- APPLICATION_MATCHER -->' in body:
        body = body.replace('<!-- APPLICATION_MATCHER -->', render_application_matcher(BASE,SITE))
        body += '<dialog id="contact-dialog" class="contact-dialog" aria-labelledby="contact-dialog-title"><header class="contact-dialog-heading"><h2 id="contact-dialog-title">Dien je vraag in</h2><button type="button" class="contact-dialog-close" data-close-contact aria-label="Sluit contactformulier"><span aria-hidden="true">×</span></button></header><div class="contact-dialog-body"><!-- CONTACT_FORM --></div></dialog>'

    if '<!-- SYSTEM_EXPLORER -->' in body:
        body = body.replace('<!-- SYSTEM_EXPLORER -->', '')
    if '<!-- PROPOSITIONS -->' in body:
        body = body.replace('<!-- PROPOSITIONS -->', propositions())
    if '<!-- REPORT_PREVIEW -->' in body:
        body = body.replace('<!-- REPORT_PREVIEW -->', (BASE/'onderdelen/rapport-preview.html').read_text(encoding='utf-8'))
    if '<!-- REPORT_READER -->' in body:
        body = body.replace('<!-- REPORT_READER -->', render_report_reader(BASE,SITE))
    if '<!-- CONTACT_FORM -->' in body:
        body = body.replace('<!-- CONTACT_FORM -->', (BASE/'onderdelen/contact-formulier.html').read_text(encoding='utf-8'))
    if '<!-- CONTACT_RESULT_TOPICS -->' in body:
        routes = load_application_routes(BASE)
        categories = {item['id']: item for item in routes['outputs']}
        topics = {}
        for route in routes['routes']:
            if route['id'] == 'uitwerking':
                continue
            category = categories[route['outputIds'][0]]
            topics['keuze-' + category['id']] = route.get('resultLabel') or category['label']
        topics.update({'keuze-' + item['id']: item['outputLabel'] for item in routes['tasks']})
        payload = json.dumps(topics, ensure_ascii=True).replace('<', '\\u003c')
        body = body.replace('<!-- CONTACT_RESULT_TOPICS -->', '<script type="application/json" data-contact-topics>' + payload + '</script>')
    title = html.escape(page['title'])
    description = html.escape(page['description'], quote=True)
    schema = {'@context':'https://schema.org','@type':'Article' if filename in knowledge_articles else ('CollectionPage' if page.get('knowledge') else 'WebPage'),'name':page['title'],'description':page['description'],'inLanguage':'nl-NL'}
    if filename.startswith('kennis-'):
        schema['headline'] = page['title'].split('|')[0].strip()
        schema['author'] = {'@type':'Organization','name':'Variana'}
    body_class = 'home' if filename == 'index.html' else ('inner-page article-page' if filename.startswith('kennis-') else 'inner-page')
    if filename in ['blauwdruk.html','specialistische-modules.html','strategie.html','analytische-verdieping.html','organisatieontwikkeling.html','marketing.html','evaluatie.html','samenhang.html','plan-van-aanpak.html']:
        body_class += ' system-detail-page'
    if filename in ('index.html', 'software.html'):
        body_class += ' editorial-page'
    if filename == 'software.html':
        body_class += ' software-page'
    extra_scripts=''
    if page.get('knowledge') or filename in [s['file'] for s in knowledge['services'].values()]:
        knowledge_css_version=hashlib.sha256((SITE/'assets/css/knowledge.css').read_bytes()).hexdigest()[:12]
        knowledge_js_version=hashlib.sha256((SITE/'assets/js/knowledge.js').read_bytes()).hexdigest()[:12]
        extra_scripts+=f'<link rel="stylesheet" href="assets/css/knowledge.css?v={knowledge_css_version}"><script src="assets/js/knowledge.js?v={knowledge_js_version}" data-index-version="{knowledge_search_version}" defer></script>'
    if '<!-- RESEARCH_EXPLORER -->' in source_body:
        research_css_version=hashlib.sha256((SITE/'assets/css/research.css').read_bytes()).hexdigest()[:12]
        research_js_version=hashlib.sha256((SITE/'assets/js/research.js').read_bytes()).hexdigest()[:12]
        extra_scripts=f'<link rel="stylesheet" href="assets/css/research.css?v={research_css_version}"><script src="assets/js/research-data.js" defer></script><script src="assets/js/research.js?v={research_js_version}" defer></script>'
    if '<!-- APPLICATION_MATCHER -->' in source_body:
        matcher_css_version=hashlib.sha256((SITE/'assets/css/application-matcher.css').read_bytes()).hexdigest()[:12]
        matcher_js_version=hashlib.sha256((SITE/'assets/js/application-matcher.js').read_bytes()).hexdigest()[:12]
        extra_scripts=f'<link rel="stylesheet" href="assets/css/application-matcher.css?v={matcher_css_version}"><script src="assets/js/application-matcher.js?v={matcher_js_version}" defer></script>'
    if '<!-- APPLICATION_MATCHER -->' in source_body:
        dialog_css_version=hashlib.sha256((SITE/'assets/css/contact-dialog.css').read_bytes()).hexdigest()[:12]
        extra_scripts+=f'<link rel="stylesheet" href="assets/css/contact-dialog.css?v={dialog_css_version}">'
    if '<!-- SYSTEM_EXPLORER -->' in source_body:
        system_css_version=hashlib.sha256((SITE/'assets/css/system-explorer.css').read_bytes()).hexdigest()[:12]
        system_js_version=hashlib.sha256((SITE/'assets/js/system-explorer.js').read_bytes()).hexdigest()[:12]
        extra_scripts+=f'<link rel="stylesheet" href="assets/css/system-explorer.css?v={system_css_version}"><script src="assets/js/system-explorer.js?v={system_js_version}" defer></script>'
    if filename=='index.html':
        cinematic_css_version=hashlib.sha256((SITE/'assets/css/cinematic.css').read_bytes()).hexdigest()[:12]
        extra_scripts=f'<link rel="preload" as="image" href="assets/images/variana-city-hero-mobile.webp" type="image/webp" media="(width <= 600px)" fetchpriority="high"><link rel="preload" as="image" href="assets/images/variana-city-hero.webp" type="image/webp" media="(width > 600px)" fetchpriority="high"><link rel="stylesheet" href="assets/css/cinematic.css?v={cinematic_css_version}">'
    if '<!-- PROPOSITIONS -->' in source_body or 'desktop-presentation' in body or filename == 'software.html':
        product_css_version=hashlib.sha256((SITE/'assets/css/product.css').read_bytes()).hexdigest()[:12]
        extra_scripts+=f'<link rel="stylesheet" href="assets/css/product.css?v={product_css_version}">'
    if '<!-- REPORT_PREVIEW -->' in source_body:
        report_css_version=hashlib.sha256((SITE/'assets/css/report-preview.css').read_bytes()).hexdigest()[:12]
        extra_scripts+=f'<link rel="stylesheet" href="assets/css/report-preview.css?v={report_css_version}">'
    if '<!-- REPORT_READER -->' in source_body:
        reader_css_version=hashlib.sha256((SITE/'assets/css/report-reader.css').read_bytes()).hexdigest()[:12]
        reader_js_version=hashlib.sha256((SITE/'assets/js/report-reader.js').read_bytes()).hexdigest()[:12]
        extra_scripts+=f'<link rel="stylesheet" href="assets/css/report-reader.css?v={reader_css_version}"><script src="assets/js/report-reader.js?v={reader_js_version}" defer></script>'
    hero_images = {
        'software.html': 'variana-desktop-achtergrond.webp',
        'toepassingen.html': 'variana-toepassingen-achtergrond.webp',
        'hoe-het-werkt.html': 'variana-organisatieblauwdruk-achtergrond.webp',
    }
    if filename in hero_images:
        hero_css_version=hashlib.sha256((SITE/'assets/css/section-heroes.css').read_bytes()).hexdigest()[:12]
        hero_image=hero_images[filename]
        if filename == 'software.html':
            extra_scripts += '<link rel="preload" as="image" href="assets/images/software/blauwdruk-concept-nl.png" type="image/png" fetchpriority="high">'
        else:
            extra_scripts += f'<link rel="preload" as="image" href="assets/images/{hero_image}" type="image/webp">'
        extra_scripts += f'<link rel="stylesheet" href="assets/css/section-heroes.css?v={hero_css_version}">'
    if any(marker in source_body for marker in ['<!-- REPORT_READER -->','<!-- APPLICATION_MATCHER -->','<!-- SYSTEM_EXPLORER -->']) or any(marker in body for marker in ['id="contact-form"','data-image-zoom','<details','<video','<iframe']):
        pearl_css_version=hashlib.sha256((SITE/'assets/css/interactive-pearl.css').read_bytes()).hexdigest()[:12]
        extra_scripts+=f'<link rel="stylesheet" href="assets/css/interactive-pearl.css?v={pearl_css_version}">'
    if any(marker in source_body for marker in ['<!-- APPLICATION_MATCHER -->','<!-- SYSTEM_EXPLORER -->','<!-- REPORT_READER -->']):
        refined_css_version=hashlib.sha256((SITE/'assets/css/refined-interface.css').read_bytes()).hexdigest()[:12]
        extra_scripts+=f'<link rel="stylesheet" href="assets/css/refined-interface.css?v={refined_css_version}">'
    config_version=hashlib.sha256((SITE/'assets/js/config.js').read_bytes()).hexdigest()[:12]
    contact_script=''
    if 'id="contact-form"' in body:
        delivery_version=hashlib.sha256((SITE/'assets/js/contact-delivery.js').read_bytes()).hexdigest()[:12]
        contact_script=f'<script src="assets/js/contact-delivery.js?v={delivery_version}" defer></script>'
    content = f'''<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><meta name="theme-color" content="#081322"><title>{title}</title><meta name="description" content="{description}"><meta property="og:title" content="{title}"><meta property="og:description" content="{description}"><meta property="og:type" content="{'article' if filename.startswith('kennis-') else 'website'}"><meta property="og:locale" content="nl_NL"><link rel="icon" href="assets/images/variana-mark.png" type="image/png"><link rel="stylesheet" href="assets/css/styles.css?v={style_version}"><script type="application/ld+json">{json.dumps(schema,ensure_ascii=False)}</script><script src="assets/js/i18n.js?v={i18n_version}" data-catalog-version="{catalog_version}" defer></script><script src="assets/js/config.js?v={config_version}" defer></script>{contact_script}<script src="assets/js/main.js?v={main_version}" defer></script>{extra_scripts}<link rel="stylesheet" href="assets/css/site-refresh.css?v={refresh_css_version}"><script src="assets/js/privacy.js?v={privacy_js_version}" defer></script></head><body class="{body_class}">{header(filename)}<main id="main">{body}</main>{footer()}{viewer() if 'data-image-zoom' in body else ''}<noscript><div class="noscript-note">Alle inhoud en links zijn beschikbaar. Voor de interactieve schermen, het mobiele menu en het versturen van het contactformulier is JavaScript nodig. Productafbeeldingen kun je ook via de afbeeldingslinks vergroten.</div></noscript></body></html>'''
    if '<!--' in body:
        raise ValueError(f'Unfilled marker in {filename}')
    canonical_path = url_map[filename]
    content = content.replace('<script src="assets/js/privacy.js', f'<script src="assets/js/metrics.js?v={metrics_js_version}" defer></script><script src="assets/js/privacy.js', 1)
    content = content.replace('</head>', seo_head(filename, page['title'], page['description'], canonical_path, page) + '</head>', 1)
    if filename in ('index.html', 'software.html'):
        editorial_version = hashlib.sha256((SITE/'assets/css/editorial.css').read_bytes()).hexdigest()[:12]
        content = content.replace('</head>', f'<link rel="stylesheet" href="assets/css/editorial.css?v={editorial_version}">' + '</head>', 1)
    theme_version = hashlib.sha256((SITE/'assets/js/theme.js').read_bytes()).hexdigest()[:12]
    preferences_version = hashlib.sha256((SITE/'assets/css/preferences.css').read_bytes()).hexdigest()[:12]
    content = content.replace('<html lang="nl">', '<html lang="nl" data-theme="dark">', 1)
    content = content.replace('<meta name="color-scheme" content="dark">', '<meta name="color-scheme" content="dark light">', 1)
    content = content.replace('<link rel="stylesheet" href="assets/css/styles.css', f'<script>document.documentElement.classList.add(\'js\')</script><script src="assets/js/theme.js?v={theme_version}"></script><link rel="stylesheet" href="assets/css/styles.css', 1)
    content = content.replace('</head>', f'<link rel="stylesheet" href="assets/css/preferences.css?v={preferences_version}">' + '</head>', 1)
    for markup in knowledge_schema(page, knowledge, url_map):
        content = content.replace('</head>', '<script type="application/ld+json">'+json.dumps(markup,ensure_ascii=False).replace('<','\\u003c')+'</script></head>', 1)
    # Root HTML files remain valid offline and normalize old web addresses.
    legacy = render_clean_page(content,canonical_path,'',url_map,url_helper_version,legacy=True)
    (SITE/filename).write_text(legacy,encoding='utf-8')
    if filename != 'index.html':
        folder = SITE/canonical_path.strip('/')
        folder.mkdir(parents=True, exist_ok=True)
        clean = render_clean_page(content,canonical_path,'../'*len(canonical_path.strip('/').split('/')),url_map,url_helper_version)
        (folder/'index.html').write_text(clean,encoding='utf-8')
if 'voorbeelden.html' not in pages:
    (SITE/'voorbeelden.html').write_text(examples_redirect(''),encoding='utf-8')
    (SITE/'voorbeelden').mkdir(exist_ok=True)
    (SITE/'voorbeelden/index.html').write_text(examples_redirect('../'),encoding='utf-8')
print(f'Built {len(pages)} clean routes and legacy HTML copies in {SITE}')
write_discovery_files(SITE, pages, url_map)

# Keep incoming links working after moving knowledge articles and the case entry.
for legacy_file, target in [('toepassingen.html','/casus/'),('blog.html','/kennisbank/'),('blauwdruk.html','/bedrijfsplan/')]:
    title = 'Verder naar Variana'
    redirect = '<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title><meta name="robots" content="noindex, follow"><link rel="canonical" href="https://variana.nl'+target+'"><script>location.replace('+json.dumps(target)+'+location.search+location.hash)</script><noscript><meta http-equiv="refresh" content="0;url='+target+'"></noscript></head><body><main><p><a href="'+target+'">Ga verder</a></p></main></body></html>'
    (SITE/legacy_file).write_text(redirect,encoding='utf-8')
    folder=SITE/legacy_file[:-5]
    folder.mkdir(exist_ok=True)
    (folder/'index.html').write_text(redirect,encoding='utf-8')
    if legacy_file == 'blauwdruk.html':
        for path, offline in [(SITE/legacy_file, 'bedrijfsplan.html'), (folder/'index.html', '../bedrijfsplan.html')]:
            online = 'location.replace('+json.dumps(target)+'+location.search+location.hash)'
            script = 'location.replace((location.protocol==="file:"?'+json.dumps(offline)+':'+json.dumps(target)+')+location.search+location.hash)'
            path.write_text(redirect.replace(online,script).replace('href="'+target+'"','href="'+offline+'"'),encoding='utf-8')
    if legacy_file == 'blog.html':
        # A cache-cold destination prevents the historical reverse redirect
        # (/kennisbank/ -> /blog/) from trapping returning visitors in a loop.
        for path, offline in [(SITE/legacy_file, 'kennisbank.html'), (folder/'index.html', '../kennisbank.html')]:
            script = "(()=>{const u=new URL('/kennisbank/',location.href);u.search=location.search;u.hash=location.hash;if(location.protocol==='file:'){location.replace("+json.dumps(offline)+"+location.search+location.hash);return;}u.searchParams.set('kb_migration','20261222');location.replace(u.href);})();"
            path.write_text(redirect.replace('location.replace('+json.dumps(target)+'+location.search+location.hash)',script),encoding='utf-8')

# Preserve the intuitive/old pricing URL without creating a competing SEO page.
for path, offline in [(SITE/'tarieven.html', 'samenwerken.html'),
                      (SITE/'tarieven/index.html', '../samenwerken.html')]:
    path.parent.mkdir(parents=True, exist_ok=True)
    fallback = '/samenwerken/#tarieven'
    script = ('(()=>{const target=location.protocol==="file:"?' + json.dumps(offline) +
              ':"/samenwerken/";location.replace(target+location.search+(location.hash||"#tarieven"));})();')
    page = ('<!doctype html><html lang="nl"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            '<title>Tarieven | Variana</title><meta name="robots" content="noindex, follow">'
            '<link rel="canonical" href="https://variana.nl/samenwerken/">'
            '<script>' + script + '</script><noscript><meta http-equiv="refresh" content="0;url=' +
            fallback + '"></noscript></head><body><main><h1>Tarieven</h1>'
            '<p><a href="' + fallback + '">Bekijk de tarieven van Variana</a></p></main></body></html>')
    path.write_text(page, encoding='utf-8')
