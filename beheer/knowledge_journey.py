"""Shared pages, article contexts and search data for the knowledge journey."""
from html import escape
from html.parser import HTMLParser
import json
import re
from urllib.parse import urlsplit

from development_route import ROLE_LABELS, advice_href, article_lookup, link

JOURNEY_FILE = 'kennisbank-leer-en-ontwikkelroute.html'
JOURNEY_URL = '/kennisbank/leer-en-ontwikkelroute/'
JOURNEY_LABEL = 'Leer- en ontwikkelroute'


def phase_file(phase):
    return 'kennisbank-fase-' + phase['id'] + '.html'


def phase_url(phase):
    return JOURNEY_URL + phase['slug'] + '/'


def context_id(phase, step, support=False):
    return ('bij-' + phase['id'] + '-' if support else 'stap-') + step['id']


def phase_link(phase, label=None, css=''):
    title = phase['label']
    return link(phase_file(phase), label or title, css,
                accessible_label=f'{label or "Fase"} · {title}')


def support_link(phase, item, articles):
    article = articles[item['article']]
    step = next(step for step in phase['steps'] if step['id'] == item['step'])
    return link(support_href(articles, phase, item), article['label'],
                accessible_label=f'{article["label"]} · {phase["label"]} · {step["label"]}')


def progress_counts(ids):
    return '<p class="journey-progress-count" data-journey-count="' + ' '.join(dict.fromkeys(ids)) + '" hidden>' + (
        '<span>Gelezen</span> <b data-read-count></b> <span>van</span> <b data-total-count></b>'
        '<span aria-hidden="true"> · </span><span>Toegepast</span> <b data-applied-count></b> '
        '<span>van</span> <b data-total-count></b></p>')


def phase_members(phase, articles):
    return [item['article'] for item in [*phase['steps'], *phase['support']] if item['article'] in articles]


def progress_center(articles):
    return ('<section class="journey-progress" aria-labelledby="journey-progress-title" data-journey-progress hidden>'
            '<h2 id="journey-progress-title">Je voortgang</h2>'
            '<p>Markeer artikelen zelf als gelezen of toegepast. Je voortgang wordt alleen in deze browser bewaard.</p>'
            '<p>Het totaal telt elk artikel één keer. Een artikel kan in meerdere fasen meetellen.</p>'
            + progress_counts(articles) +
            '<details><summary>Voortgang wissen</summary><p>Hiermee wis je je markeringen voor de hele kennisbank in deze browser.</p>'
            '<button type="button" class="button secondary" data-journey-reset>Wis mijn voortgang</button></details>'
            '<p role="status" data-journey-status></p></section>')


def mark_article(article):
    return (f'<section class="journey-article-progress" data-journey-mark="{article}" hidden>'
            '<h2>Mijn voortgang bij dit artikel</h2><div class="journey-mark-controls">'
            '<label><input type="checkbox" data-mark="read"> <span>Gelezen</span></label>'
            '<label><input type="checkbox" data-mark="applied"> <span>Toegepast</span></label></div>'
            '<p role="status" data-journey-status></p></section>')


def step_href(articles, step):
    return articles[step['article']]['file'] + '#stap-' + step['id']


def support_href(articles, phase, item):
    return articles[item['article']]['file'] + '#' + context_id(phase, {'id': item['step']}, True)


def route_cards(data, with_counts=False):
    articles = article_lookup(data)
    cards = []
    for number, phase in enumerate(data['developmentRoute']['phases'], 1):
        content = (f'<span class="journey-number" aria-hidden="true">{number:02d}</span>'
                   f'<strong>{escape(phase["label"])}</strong><span class="journey-card-copy">{escape(phase["goal"])}</span>')
        counts = progress_counts(phase_members(phase, articles)) if with_counts else ''
        accessible = escape(phase['label'], quote=True)
        cards.append(f'<li><a aria-label="Fase · {accessible}" href="{phase_file(phase)}">{content}</a>{counts}</li>')
    return '<ol class="journey-map">' + ''.join(cards) + '</ol>'


def phase_pages(data, breadcrumb):
    articles = article_lookup(data)
    phases = data['developmentRoute']['phases']
    result = {}
    journey_intro = (
        '<section class="page-intro container">' + breadcrumb([(JOURNEY_LABEL, None)]) +
        f'<h1>{JOURNEY_LABEL}</h1>'
        '<p class="lead">Leer bedrijfskunde of werk aan je onderneming in tien samenhangende fasen.</p></section>')
    journey_body = (
        '<div class="container journey-hub"><div class="journey-guide">'
        '<section id="zelfstudie"><h2>Gebruik de route voor zelfstudie</h2>'
        '<p>Start met fase 01 en lees de processtappen in volgorde. Gebruik de verdiepingen om methoden beter te begrijpen en vergelijk je redenering met de voorbeelden.</p>'
        '<p>Je kiest je eigen tempo. De route biedt zelfstudie zonder accreditatie of certificering.</p></section>'
        '<section id="werkboek"><h2>Gebruik de route als werkboek</h2>'
        '<p>Begin met je eigen vraag en leg per stap de invoer, bronnen, aannames en uitkomsten vast. Gebruik de invulformats en toetsen in de artikelen om je werk te controleren.</p>'
        '<p>Heb je al een onderneming? Stap in bij de fase die je nu nodig hebt en ga terug zodra nieuwe informatie een eerdere keuze verandert.</p></section></div>'
        + progress_center(articles) +
        '<section aria-labelledby="journey-phases"><h2 id="journey-phases">De tien ontwikkelfasen</h2>'
        + route_cards(data, True) + '</section>'
        '<section class="knowledge-services"><h2>Onderbouw een specifieke beslissing</h2>'
        '<p>Bij elke fase kun je de adviesroute gebruiken om alternatieven af te wegen en tot een onderbouwd besluit te komen.</p>'
        + link(advice_href(data), 'Bekijk het stappenplan voor een advies', 'text-link') + '</section></div>')
    result[JOURNEY_FILE] = {'title':'Leer- en ontwikkelroute bedrijfskunde | Variana Kennisbank',
                            'description':'Gebruik de Variana Kennisbank als zelfstudieroute of werkboek. Kies uit tien fasen en gebruik de artikelen, oefeningen en toetsen op je eigen tempo.',
                            'url':JOURNEY_URL, 'body':journey_intro + journey_body, 'knowledge':{'kind':'journey'}}
    all_steps = {step['id']: step for phase in phases for step in phase['steps'] if step['article'] in articles}
    for index, phase in enumerate(phases):
        earlier = phases[index-1] if index else None
        following = phases[index+1] if index+1 < len(phases) else None
        intro = ('<section class="page-intro container">' + breadcrumb([(JOURNEY_LABEL, JOURNEY_FILE), (phase['label'], None)])
                 + f'<p class="eyebrow"><span>Fase</span> {index+1:02d} / {len(phases)}</p><h1>{escape(phase["label"])}</h1>'
                 + f'<p class="lead">{escape(phase["introduction"])}</p></section>')
        prerequisites = (phase_link(earlier) + f'<p>{escape(earlier["output"])}</p>' if earlier else
                         '<p>Een bedrijfsidee of verbeterinitiatief en eerste waarnemingen zijn genoeg om te beginnen.</p>')
        steps = ''.join(f'<li><h3>{link(step_href(articles, step), step["label"])}</h3>'
                        f'<p class="knowledge-category-label">{ROLE_LABELS[step["role"]]}</p>'
                        '<dl class="development-io"><dt>Invoer</dt>'
                        f'<dd>{escape(step["input"])}</dd><dt>Leg vast</dt><dd>{escape(step["output"])}</dd></dl></li>'
                        for step in phase['steps'] if step['article'] in articles)
        support = ''.join('<li>' + support_link(phase, item, articles)
                          + f' <span class="knowledge-category-label">{ROLE_LABELS[item["role"]]}</span>'
                          + '<p><span>Bij de stap</span> ' + link(step_href(articles, all_steps[item['step']]), all_steps[item['step']]['label']) + '</p>'
                          + (f'<p>{escape(item["condition"])}</p>' if item.get('condition') else '') + '</li>'
                          for item in phase['support'] if item['article'] in articles and item['step'] in all_steps)
        feedback = ''.join('<li>' + escape(item['label']) + ' ' + link(step_href(articles, all_steps[item['step']]),
                            all_steps[item['step']]['label']) + '</li>' for item in phase['feedback'] if item['step'] in all_steps)
        onward = (f'<p>{escape(following["introduction"])}</p>' + phase_link(following, css='button primary')
                  if following else '<p>Leg de gemeten effecten vast. Kies op basis daarvan de fase waarin je wilt bijsturen.</p>'
                  + link(JOURNEY_FILE, 'Bekijk alle ontwikkelfasen', 'button secondary'))
        main = ('<div class="container knowledge-layout journey-phase-layout"><div class="knowledge-main development-route">'
                '<section><h2>Doel van deze fase</h2>' + f'<p>{escape(phase["goal"])}</p>'
                + '<h3>Wat heb je vooraf nodig?</h3>' + prerequisites + progress_counts(phase_members(phase, articles)) + '</section>'
                '<section id="fasestappen"><h2>Werkzaamheden in deze fase</h2>'
                + f'<p>{escape(phase["sequence"])}</p><ol class="development-steps">{steps}</ol></section>'
                + (f'<section><h2>Verdieping, hulpmiddelen en toetsen</h2><ul class="journey-support">{support}</ul></section>' if support else '')
                + '<section><h2>Wat leg je vast aan het einde?</h2>' + f'<p>{escape(phase["output"])}</p></section>'
                + (f'<section><h2>Wanneer ga je terug?</h2><ul>{feedback}</ul></section>' if feedback else '')
                + ('<section><h2>Marktonderzoek uitbesteden</h2><p>Variana kan de vijf samenhangende marktanalyses als dienst uitvoeren.</p>'
                   + link('analyse.html#fase-markt', 'Bekijk het analysepakket', 'text-link') + '</section>' if phase['id']=='markt' else '')
                + '<section class="journey-finish"><h2>' + ('Volgende fase' if following else 'Verder verbeteren')
                + '</h2>' + onward + '</section></div>'
                + process_sidebar(data, phase['id']) + '</div>')
        result[phase_file(phase)] = {'title': f'Fase {index+1:02d}: {phase["label"]} | Variana Kennisbank',
                                    'description': phase['introduction'], 'url': phase_url(phase),
                                    'body':intro+main, 'knowledge':{'kind':'phase','phase':phase['id']}}
    return result


def process_neighbors(data, index):
    phases = data['developmentRoute']['phases']
    entries = []
    for neighbor, label in ((index - 1, 'Vorige fase'), (index + 1, 'Volgende fase')):
        if 0 <= neighbor < len(phases):
            phase = phases[neighbor]
            entries.append('<li><span>' + label + '</span> ' + phase_link(phase) + '</li>')
    return '<ul class="journey-neighbors">' + ''.join(entries) + '</ul>'


def process_sidebar(data, current_phase=None):
    articles = article_lookup(data)
    groups = []
    for number, phase in enumerate(data['developmentRoute']['phases'], 1):
        active = phase['id'] == current_phase
        step_links = ''.join(f'<li>{link(step_href(articles, item), item["label"])}</li>'
                             for item in phase['steps'] if item['article'] in articles)
        support = ''.join(f'<li>{support_link(phase, item, articles)}'
                          f' <small>{ROLE_LABELS[item["role"]]}</small></li>'
                          for item in phase['support'] if item['article'] in articles)
        current = ' aria-current="location"' if active else ''
        groups.append(f'<details class="journey-phase-group" data-route-phase="{phase["id"]}"' + (' open' if active else '')
                      + f'><summary{current}><span class="journey-number" aria-hidden="true">{number:02d}</span> '
                      f'<span>{escape(phase["label"])}</span></summary><div>'
                      + phase_link(phase, 'Bekijk het faseoverzicht')
                      + process_neighbors(data, number - 1)
                      + progress_counts(phase_members(phase, articles)) + f'<ol>{step_links}</ol>'
                      + (f'<details class="journey-phase-support"><summary>Verdieping en hulpmiddelen</summary><ul>{support}</ul></details>' if support else '')
                      + '</div></details>')
    return ('<aside class="journey-sidebar" id="kennisbank-routebalk"><details class="knowledge-navigation" data-journey-navigation open>'
            '<summary>Ontwikkelfasen</summary><script>if(window.matchMedia("(max-width: 1150px)").matches)document.currentScript.parentElement.open=false;</script><nav aria-label="Procesnavigatie">'
            + link(JOURNEY_FILE,JOURNEY_LABEL, 'knowledge-all') + ''.join(groups)
            + link(advice_href(data),'Advies bij een beslissing','knowledge-all') + '</nav></details></aside>')


def article_contexts(data, article):
    articles = article_lookup(data)
    phases = data['developmentRoute']['phases']
    sequence = [(phase, step) for phase in phases for step in phase['steps'] if step['article'] in articles]
    positions = {step['id']: i for i, (_, step) in enumerate(sequence)}
    contexts = []
    for number, phase in enumerate(phases, 1):
        for step in phase['steps']:
            if step['article'] == article['id']:
                contexts.append((phase, number, step, None))
        seen = set()
        for item in phase['support']:
            if item['article'] == article['id'] and item['step'] in positions and item['step'] not in seen:
                contexts.append((phase, number, sequence[positions[item['step']]][1], item))
                seen.add(item['step'])
    contexts.sort(key=lambda context: context[3] is not None)
    if not contexts:
        advice = [link('adviesrapport.html#advies-'+item['id'],item['label']) for item in data['developmentRoute']['advice']
                  if article['id'] in item['articles']]
        content = ('<p>Gebruik dit artikel bij een afzonderlijke beslisvraag in de adviesroute.</p>'
                   '<ul>' + ''.join('<li>'+a+'</li>' for a in advice) + '</ul>'
                   '<p><a href="adviesrapport.html#adviesroute">Ga verder met de adviesroute</a></p>')
        return ('<nav class="journey-context" id="article-route-title" aria-label="Positie in de ontwikkelroute">'
                '<h2>Dit artikel in de ontwikkelroute</h2>' + content + '</nav>',
                '<section class="journey-finish"><h2>Volgende stap</h2>' + content + '</section>', None)
    chooser = ''
    if len(contexts) > 1:
        choices = []
        for phase, number, step, item in contexts:
            label = ROLE_LABELS[item['role']] if item else ROLE_LABELS[step['role']]
            choices.append(f'<li>{link("#" + context_id(phase, step, bool(item)), f"{number:02d} {phase["label"]} · {label} · {step["label"]}")}</li>')
        chooser = '<details class="journey-context-picker"><summary>Kies een andere routecontext</summary><ul>' + ''.join(choices) + '</ul></details>'
    rows, endings = [], []
    for phase, number, step, item in contexts:
        identifier = context_id(phase, step, bool(item))
        index = positions[step['id']]
        previous = sequence[index-1][1] if index else None
        following = sequence[index+1][1] if index+1 < len(sequence) else None
        back = (link(step_href(articles, previous),previous['label']) if previous else
                link(JOURNEY_FILE,'Begin van de route'))
        current = escape(step['label']) if not item else link(step_href(articles,step),step['label'])
        next_link = (link(step_href(articles,step),step['label']) if item else
                     link(step_href(articles,following),following['label']) if following else
                     link(JOURNEY_FILE,'Kies waar je wilt bijsturen'))
        next_text = ('Gebruik deze verdieping om de bijbehorende processtap aan te vullen.' if item else
                     'Neem het resultaat van dit artikel mee naar de volgende stap.' if following else
                     'Gebruik je praktijkresultaten om een gerichte verbeterfase te kiezen.')
        next_input = ('<p><strong>Invoer</strong> <span>' + escape(following['input']) + '</span></p>' if following and not item else '')
        input_output = (f'<p>{escape(item["condition"])}</p>' if item and item.get('condition') else '')
        if item:
            input_output += f'<dl class="development-io"><dt>Invoer voor de processtap</dt><dd>{escape(step["input"])}</dd><dt>Bijdrage van dit artikel</dt><dd>{escape(article["summary"])}</dd></dl>'
        else:
            input_output = f'<dl class="development-io"><dt>Invoer</dt><dd>{escape(step["input"])}</dd><dt>Leg vast</dt><dd>{escape(step["output"])}</dd></dl>'
        badge = ROLE_LABELS[item['role'] if item else step['role']]
        rows.append(f'<section class="journey-context-row" id="{identifier}" data-route-context="{identifier}" data-phase="{phase["id"]}">'
                    f'<p><span>Fase</span> {number:02d} · {phase_link(phase)} · <span>{badge}</span></p>'
                    '<dl class="journey-step-nav"><div><dt>Vorige stap</dt><dd>' + back + '</dd></div>'
                    '<div><dt>Huidige processtap</dt><dd>' + current + '</dd></div>'
                    '<div><dt>Volgende stap</dt><dd>' + next_link + '</dd></div></dl>' + input_output + '</section>')
        endings.append(f'<div data-route-ending="{identifier}"><p>{next_text}</p>{next_input}<p>{next_link}</p></div>')
    return ('<nav class="journey-context" id="article-route-title" aria-label="Positie in de ontwikkelroute">'
            '<h2>Dit artikel in de ontwikkelroute</h2>' + chooser + ''.join(rows) + '</nav>',
            '<section class="journey-finish"><h2>Volgende stap</h2>' + ''.join(endings) + '</section>', contexts[0][0]['id'])



class ArticleOutline(HTMLParser):
    """Read meaningful anchors without rewriting the article's source markup."""
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.offsets = [0] + [newline.end() for newline in re.finditer('\n', source)]
        self.article = None
        self.opening_end = None
        self.article_end = None
        self.headings = []
        self.downloads = []
        self.active = None
        self.text = []
        self.feed(source)

    def source_position(self):
        line, column = self.getpos()
        return self.offsets[line-1] + column

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        if tag == 'article' and self.article is None:
            self.article = self.source_position()
        if tag in ('h2', 'h3') and self.article is not None and self.article_end is None:
            self.active = (tag, self.source_position(), attributes.get('id'), None, [])
        if tag == 'a' and (attributes.get('download') is not None or 'download' in attributes):
            self.active = (tag, self.source_position(), None, attributes.get('href'), [])

    def handle_endtag(self, tag):
        if tag == 'section' and self.opening_end is None:
            self.opening_end = self.source_position() + len('</section>')
        if tag == 'article' and self.article_end is None:
            self.article_end = self.source_position()
        if self.active and tag == self.active[0]:
            _, pos, identifier, href, pieces = self.active
            name = ' '.join(''.join(pieces).split())
            if tag == 'a':
                self.downloads.append((href, name))
            else:
                self.headings.append((pos, identifier, name))
            self.active = None

    def handle_data(self, data):
        if self.active:
            self.active[-1].append(data)
        if self.article is not None and self.article_end is None:
            self.text.append(data)


# Older guides use topic-specific labels for their existing practical material.
PRACTICAL = {
    'analyse-voorbereiden': 'Kopieer deze briefing',
    'rapport-beoordelen': 'Beantwoordt het rapport de afgesproken vraag',
    'scenarios-vergelijken': 'Beschrijf eerst welke keuze voorligt',
    'adviesrapport': 'Formuleer een concrete beslisvraag',
    'bedrijf-startklaar-maken': 'Invulformat 1',
    'haalbaarheidsonderzoek': 'Invulstructuur voor jouw',
    'ondernemingsplan-maken': 'Een businessplan op één A4',
    'ondernemingsplan-maken-met-ai': 'Geef AI een beslisvraag',
    'ondernemingsplan-voorbeeld': 'Ondernemingsplan template',
    'ondernemingsplan-met-chatgpt': 'Begin met één basisdossier',
    'marktonderzoek-met-ai': 'Controleprotocol voor marktonderzoek',
    'concurrentieanalyse': 'Kopieerbare concurrentiematrix',
    'swot-analyse': 'SWOT-analyse invullen:',
    'omgevingsanalyse': 'Omgevingsanalyse voorbeeld: invulstructuur',
    'positionering-en-usp': 'Invulformat 1',
}
PRACTICAL_PATTERN = re.compile(r'\b(?:invul(?:format|structuur|model|kaart)|zelf invullen|checklist|keuzehulp|controleprotocol)\b', re.I)
EXAMPLE_PATTERN = re.compile(r'\b(?:\w*voorbeeld|casus)\b.*(?:\bnoor\b|:|^.{0,50}$)|\bnoor:', re.I)
WORK_PATTERN = re.compile(r'^(?:\d+[.:)]|stap \d|een .+ in (?:zes|zeven|\d+) stappen)', re.I)
SOURCES_PATTERN = re.compile(r'^(?:vakbronnen|bronnen\b|bronnen en\b)', re.I)


def reading_layout(body, article):
    outline = ArticleOutline(body)
    if outline.article is None or outline.opening_end is None or not outline.headings:
        raise ValueError('Article needs an opening, body and headings: ' + article['id'])
    first = outline.headings[0]
    override = PRACTICAL.get(article['id'])
    practical = next((h for h in outline.headings if override.lower() in h[2].lower()), None) if override else None
    if practical is None:
        practical = next((h for h in outline.headings if PRACTICAL_PATTERN.search(h[2])), None)
    if practical is None:
        practical = next((h for h in outline.headings if WORK_PATTERN.search(h[2])), first)
    example = next((h for h in outline.headings if EXAMPLE_PATTERN.search(h[2]) and h != practical and
                    not any(word in h[2].lower() for word in ('voorbeeldprompts','voorbeeldvragen'))), None)
    example_overrides = {'ondernemingsplan-maken':'Maak een financieel plan en reken scenario’s door',
                         'ondernemingsplan-maken-met-ai':'Controleer of omzet, capaciteit en betalingen kloppen',
                         'ondernemingsplan-beoordelen':'Wat is nu het oordeel over Noor',
                         'product-market-fit':'Product-market fit voorbeeld: de mobiele',
                         'organisatiestructuur':'Organisatiestructuur voorbeeld:',
                         'personeelsplan':'Personeelsplan voorbeeld:',
                         'projectplanning':'Projectplanning voorbeeld:',
                         'omzetprognose':'Praktijkvoorbeeld: omzetprognose',
                         'exploitatiebegroting':'Exploitatiebegroting voorbeeld:',
                         'marktsegmentatie':'Marktsegmentatie voorbeeld:'}
    if article['id'] in example_overrides:
        example = next((h for h in outline.headings if example_overrides[article['id']] in h[2]),example)
    if article['id'] == 'ondernemingsplan-voorbeeld':
        example = first
    sources = next((h for h in outline.headings if SOURCES_PATTERN.search(h[2])), None)

    entries = [('artikel-uitleg', first, 'Begrijpen en leren'),
               ('artikel-toepassen', practical, 'Direct zelf toepassen')]
    if example:
        entries.append(('artikel-voorbeeld', example, 'Voorbeeld'))
    if sources:
        entries.append(('artikel-bronnen', sources, 'Bronmateriaal'))
    insertions = {}

    def heading_target(heading, identifier):
        position, existing, _ = heading
        if not existing:
            insertions[position] = insertions.get(position, '') + f'<span id="{identifier}" class="journey-anchor"></span>'
        return '#' + (existing or identifier)

    links = [link(heading_target(heading, identifier), label, 'button primary' if identifier=='artikel-toepassen' else 'button secondary')
             for identifier, heading, label in entries]
    related_tasks = [heading for heading in outline.headings if heading != practical and
                     PRACTICAL_PATTERN.search(heading[2]) and 'voorbeeld' not in heading[2].lower()]
    if related_tasks:
        task_links = ''.join('<li>' + link(heading_target(heading, f'werkblad-{index}'), heading[2]) + '</li>'
                             for index, heading in enumerate(related_tasks, 1))
        position = practical[0]
        insertions[position] = insertions.get(position, '') + (
            '<nav class="journey-worksheets" aria-label="Invulformats en controles">'
            '<h3>Invulformats en controles</h3><ul>' + task_links + '</ul></nav>')
    links.append(link('#artikel-belang','Belang voor je onderneming'))
    if outline.downloads:
        links.append(link('#artikel-downloads','Downloads'))
    reading_nav = '<nav class="journey-reading" aria-label="Kies hoe je dit artikel gebruikt">' + ''.join(links) + '</nav>'

    downloads = {}
    for href, label in outline.downloads:
        if not href or not href.startswith('assets/downloads/'):
            continue
        category = ('Rekenmodellen' if re.search(r'rekenmodel|begrotingsmodel',label,re.I) else
                    'Uitgewerkte voorbeelden' if 'voorbeeld' in label.lower() else 'Invulformats')
        downloads.setdefault(category, {})[href] = label
    file_list = ''
    if downloads:
        lists = ''.join(f'<h3>{category}</h3><ul>' + ''.join(
            f'<li><a href="{escape(href, quote=True)}" download>{escape(label)}</a></li>' for href,label in items.items())
            + '</ul>' for category,items in downloads.items())
        file_list = f'<section class="journey-downloads" id="artikel-downloads"><h2>Downloads</h2>{lists}<p>De bestanden zijn Nederlandstalig.</p></section>'
    for position in sorted(insertions, reverse=True):
        body = body[:position] + insertions[position] + body[position:]
    return body[:outline.opening_end], body[outline.opening_end:], reading_nav, file_list, {
        'practical': practical[2], 'example': example[2] if example else None,
        'sources': sources[2] if sources else None
    }


# Known ways readers phrase the same question. Assignments here only affect local search.
QUESTION_HINTS = {
    'salesplan': 'hoe vind ik klanten klanten vinden nieuwe klanten werven acquisitie how do I find customers get clients acquire customers',
    'doelgroepanalyse': 'hoe bepaal ik mijn doelgroep wie zijn mijn klanten how do I identify my target audience customer segments',
    'personeelsplan': 'hoeveel personeel heb ik nodig hoeveel mensen nodig hoeveel medewerkers how many staff do I need how many employees',
    'capaciteitsplanning': 'hoeveel uren fte personeel heb ik nodig hours people needed staffing',
    'prijsstrategie': 'hoe bepaal ik mijn verkoopprijs hoe bereken ik de verkoopprijs welke prijs vraag ik how do I set my selling price how much should I charge',
    'investeringsbegroting': 'hoeveel geld heb ik nodig om te starten startkapitaal startgeld how much money do I need to start start up capital',
    'liquiditeitsbegroting': 'hoe bereken ik mijn cashflow kasstroom cash flow how do I calculate my cash flow',
    'financieringsbegroting': 'hoe financier ik mijn initiatief startkapitaal lening funding capital finance a business',
    'marktonderzoek-doen': 'onderzoek mijn markt deskresearch fieldresearch market research field research',
    'bedrijf-aansturen': 'bedrijf managen kpi dashboard management bedrijfsvoering run a business manage a team',
    'bedrijf-startklaar-maken': 'ready to launch startup checklist startklaar livegang',
    'bedrijfsidee-uitwerken': 'bedrijf beginnen onderneming oprichten start a business business idea',
    'omzetprognose': 'omzet schatten verwachte verkoop sales forecast expected revenue',
    'strategisch-plan': 'strategische richting doelen bedrijfsstrategie company direction business strategy',
    'bedrijfsprocessen-verbeteren': 'proces optimaliseren efficiency doorlooptijd process improvement performance',
    'bedrijfsprocessen': 'processen in kaart workflow process map',
    'ondernemingsplan-maken': 'businessplan schrijven write a business plan',
    'klanttevredenheid-meten': 'tevreden klanten klantfeedback meten customer satisfaction customer feedback measure nps csat ces',
    'klantonderzoek': 'interview enquête enquete klantvragen user research sample survey',
}

SEARCH_WORDS = re.compile(r'[^\W_]+', re.UNICODE)


def write_search_index(site, base, data, pages, routes):
    terms = {}
    for item in data['intentGroups']:
        kind, identifier = item['target'].split(':', 1)
        if kind == 'article':
            terms.setdefault(identifier, []).extend(item['keywords'])
    index = []
    for item in article_lookup(data).values():
        page = pages[item['file']]
        body = (base / page['body_file']).read_text(encoding='utf-8')
        outline = ArticleOutline(body)
        keywords = ' '.join(terms.get(item['id'], []))
        words = set(SEARCH_WORDS.findall(' '.join(outline.text).casefold()))
        # Keep names, headings and terms complete. Store distinctive body words once.
        content = ' '.join(sorted(word for word in words if len(word) >= 3 and not word.isdecimal()))
        index.append({'path': routes[item['file']], 'title': item['label'], 'summary': item['summary'],
                      'topics': ' '.join(heading[2] for heading in outline.headings),
                      'keywords': keywords, 'questions': QUESTION_HINTS.get(item['id'], ''), 'content': content})
    (site / 'assets/js/knowledge-search-index.json').write_text(
        json.dumps(index, ensure_ascii=False, separators=(',',':')), encoding='utf-8')


