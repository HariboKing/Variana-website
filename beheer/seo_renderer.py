"""Small shared SEO additions for the existing static routes."""
import html
import json

ORIGIN = 'https://variana.nl'


def seo_head(filename, title, description, canonical_path, page=None):
    url = ORIGIN + canonical_path
    organization = {'@type': 'Organization', '@id': ORIGIN + '/#organization',
                    'name': 'Variana', 'legalName': 'TWOC B.V.', 'url': ORIGIN + '/',
                    'logo': ORIGIN + '/assets/images/variana-mark.png',
                    'email': 'info@variana.nl',
                    'sameAs': ['https://www.linkedin.com/company/variana/']}
    website = {'@type': 'WebSite', '@id': ORIGIN + '/#website', 'url': ORIGIN + '/',
               'name': 'Variana', 'inLanguage': 'nl-NL',
               'publisher': {'@id': organization['@id']}}
    graph = [organization, website]
    service_names = {'analyse.html': 'Marktanalyses', 'bedrijfsplan.html': 'Blauwdrukken en bedrijfsplannen',
                     'blauwdruk.html': 'Organisatieblauwdruk', 'adviesrapport.html': 'Adviesrapport',
                     'specialistische-modules.html': 'Specialistische uitwerkingen'}
    if filename in service_names:
        graph.append({'@type': 'Service', '@id': url + '#service', 'url': url,
                      'name': service_names[filename], 'description': description,
                      'provider': {'@id': organization['@id']}})
    data = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False).replace('<', '\\u003c')
    image = ORIGIN + '/assets/images/variana-city-hero.webp'
    alt = 'Variana: kantoor met uitzicht op de stad'
    esc = lambda value: html.escape(value, quote=True)
    robots = 'index, follow, max-image-preview:large' if (page or {}).get('indexable', True) else 'noindex, follow'
    return (f'<meta name="robots" content="{robots}">'
            f'<meta property="og:site_name" content="Variana"><meta property="og:image" content="{image}">'
            f'<meta property="og:image:alt" content="{alt}"><meta name="twitter:card" content="summary_large_image">'
            f'<meta name="twitter:title" content="{esc(title)}"><meta name="twitter:description" content="{esc(description)}">'
            f'<meta name="twitter:image" content="{image}"><script type="application/ld+json">{data}</script>')


def write_discovery_files(site, pages, routes):
    urls = [ORIGIN + routes[name] for name, page in pages.items() if page.get('indexable', True)]
    sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    sitemap += ''.join(f'  <url><loc>{html.escape(url)}</loc></url>\n' for url in urls)
    (site / 'sitemap.xml').write_text(sitemap + '</urlset>\n', encoding='utf-8')
    (site / 'robots.txt').write_text('User-agent: *\nAllow: /\nDisallow: /beheer/\nDisallow: /apps/\n\nSitemap: ' + ORIGIN + '/sitemap.xml\n', encoding='utf-8')
