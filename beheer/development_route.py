"""Generate the development route alongside the thematic knowledge bank."""
from html import escape
import re


ROLE_LABELS = {
    'processtap': 'Processtap',
    'verdieping': 'Verdieping',
    'validatie': 'Validatie',
    'hulpmiddel': 'Hulpmiddel',
}
ADVICE = 'adviesroute'


def load_route(data):
    route = data['developmentRoute']
    articles = {a['id'] for a in data['articles'] if a['status'] == 'published'}
    phases = route['phases']
    phase_ids = {phase['id'] for phase in phases}
    steps = [step for phase in phases for step in phase['steps']]
    step_ids = {step['id'] for step in steps}
    if len(phase_ids) != len(phases) or len(step_ids) != len(steps):
        raise ValueError('Duplicate development phase or step')
    covered = set()
    for phase in phases:
        own_steps = {step['id'] for step in phase['steps']}
        if not own_steps or phase['service'] not in data['services']:
            raise ValueError('Invalid development phase: ' + phase['id'])
        for item in [*phase['steps'], *phase['support']]:
            if item['article'] not in articles or item['role'] not in ROLE_LABELS:
                raise ValueError('Invalid route article or role: ' + item['article'])
            covered.add(item['article'])
        if phase['service'] != 'bedrijfsplan' and not phase.get('overviewLink'):
            raise ValueError('A phase on another page needs a descriptive link: ' + phase['id'])
        if any(item['step'] not in own_steps for item in phase['support']):
            raise ValueError('Support must link to a step in its own phase: ' + phase['id'])
        if any(item['step'] not in step_ids for item in phase['feedback']):
            raise ValueError('Unknown feedback destination: ' + phase['id'])
    advice_ids = {item['id'] for item in route['advice']}
    if len(advice_ids) != len(route['advice']):
        raise ValueError('Duplicate advice step')
    for item in route['advice']:
        if not item['articles'] or any(article not in articles or role not in ROLE_LABELS
                                       for article, role in item['articles'].items()):
            raise ValueError('Unknown advice article or role: ' + item['id'])
        covered.update(item['articles'])
    for identifier in phase_ids | step_ids | advice_ids:
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', identifier):
            raise ValueError('Invalid route identifier: ' + identifier)
    if covered != articles:
        raise ValueError('Published articles without a route role: ' + ', '.join(sorted(articles - covered)))
    if [entry['service'] for entry in route['entries']] != ['bedrijfsplan', 'analyse', 'adviesrapport']:
        raise ValueError('Expected the three knowledge bank entrances')
    market = next(phase for phase in phases if phase['id'] == 'markt')
    package = route['commercialAnalyses']
    if len(set(package)) != 5 or not set(package) <= {step['id'] for step in market['steps']}:
        raise ValueError('The analysis package must reference five market research steps')


def link(path, label, css='', accessible_label=None):
    class_attr = f' class="{css}"' if css else ''
    name_attr = f' aria-label="{escape(accessible_label, quote=True)}"' if accessible_label else ''
    return f'<a{class_attr}{name_attr} href="{escape(path, quote=True)}">{escape(label)}</a>'


def article_lookup(data):
    return {article['id']: article for article in data['articles'] if article['status'] == 'published'}


def phase_href(data, phase):
    return data['services'][phase['service']]['file'] + '#fase-' + phase['id']


def phase_navigation_link(data, phase):
    return link(phase_href(data, phase), phase['label'],
                accessible_label=phase['label'] + ' · Fase')


def advice_href(data):
    return data['services']['adviesrapport']['file'] + '#' + ADVICE


def article_link(articles, article, label=None, anchor=''):
    item = articles[article]
    return link(item['file'] + anchor, label or item['label'])


def step_link(data, articles, step):
    uses = sum(item['article'] == step['article']
               for phase in data['developmentRoute']['phases'] for item in phase['steps'])
    anchor = '#stap-' + step['id'] if uses > 1 else ''
    return article_link(articles, step['article'], step['label'], anchor)


def listed(items):
    return '<ul>' + ''.join('<li>' + item + '</li>' for item in items) + '</ul>'


def role_labels(data, article):
    route = data['developmentRoute']
    roles = {item['role'] for phase in route['phases'] for item in [*phase['steps'], *phase['support']]
             if item['article'] == article}
    roles.update(item['articles'][article] for item in route['advice'] if article in item['articles'])
    return [label for key, label in ROLE_LABELS.items() if key in roles]


def route_index(data):
    route = data['developmentRoute']
    entries = []
    for entry in route['entries']:
        service = entry['service']
        target = data['services'][service]['file']
        if service == 'bedrijfsplan':
            target += '#ontwikkelroute'
        elif service == 'analyse':
            target += '#fase-markt'
        else:
            target += '#' + ADVICE
        entries.append(f'<a class="knowledge-topic-card" href="{target}"><h3>{escape(entry["label"])}</h3>'
                       f'<p>{escape(entry["description"])}</p></a>')
    phases = ''.join(f'<li>{phase_navigation_link(data, phase)}<p>{escape(phase["goal"])}</p></li>'
                     for phase in route['phases'])
    return ('<section class="development-route" aria-labelledby="knowledge-route-title">'
            '<h2 id="knowledge-route-title">Kies waar je wilt beginnen</h2>'
            '<div class="knowledge-topics development-entries">' + ''.join(entries) + '</div>'
            '<h3>De negen ontwikkelfasen</h3><ol class="development-overview">' + phases + '</ol></section>')



def plan_phase_overview(data, article_id):
    phases = data['developmentRoute']['phases']
    items = []
    for phase in phases:
        current = any(step['article'] == article_id for step in phase['steps'])
        phase_link = phase_navigation_link(data, phase)
        if current:
            phase_link = f'<strong aria-current="step">{phase_link}</strong>'
        items.append(f'<li>{phase_link}</li>')
    return ('<section class="section container development-route article-development" '
            'aria-labelledby="plan-phase-overview"><h2 id="plan-phase-overview">De negen ontwikkelfasen</h2>'
            '<ol class="development-jump">' + ''.join(items) + '</ol></section>')


def route_sidebar(data):
    phases = (phase_navigation_link(data, phase) for phase in data["developmentRoute"]["phases"])
    return ('<details class="knowledge-category"><summary>Ontwikkelroute</summary><div>'
            + ''.join(phases) + link(advice_href(data), 'Advies bij een beslissing') + '</div></details>')


def phase_panel(data, phase, number, expanded=False, show_service_link=False):
    heading = (f'<summary><h3><span aria-hidden="true">{number:02d}</span> '
               f'<span>{escape(phase["label"])}</span></h3></summary>')
    is_open = ' open' if expanded else ''
    intro = (f'<details class="development-phase" id="fase-{phase["id"]}"{is_open}>' + heading
             + f'<p>{escape(phase["goal"])}</p><p><strong>Resultaat</strong> <span>{escape(phase["output"])}</span></p>')
    if show_service_link:
        intro += ('<div class="button-row">' + link(phase_href(data, phase), phase['overviewLink'], 'button secondary')
                  + '</div>')

    phases = data['developmentRoute']['phases']
    following = phases[number] if number < len(phases) else None
    onward = ''
    if following and (phase['service'] != following['service']):
        onward = '<p><strong>Volgende fase</strong> ' + phase_navigation_link(data, following) + '</p>'

    articles = article_lookup(data)
    sequence = [step for group in data['developmentRoute']['phases'] for step in group['steps']]
    by_step = {step['id']: step for step in sequence}
    package = data['developmentRoute']['commercialAnalyses'] if phase['id'] == 'markt' else []
    steps = []
    for step in phase['steps']:
        if step['article'] not in articles:
            continue
        badge = ' · <span>In het analysepakket</span>' if step['id'] in package else ''
        steps.append(f'<li><strong>{step_link(data, articles, step)}</strong>{badge}'
                     '<dl class="development-io"><dt>Invoer</dt>'
                     f'<dd>{escape(step["input"])}</dd><dt>Leg vast</dt><dd>{escape(step["output"])}</dd></dl></li>')
    support = []
    for item in phase['support']:
        if item['article'] not in articles or by_step[item['step']]['article'] not in articles:
            continue
        condition = f'<p>{escape(item["condition"])}</p>' if item.get('condition') else ''
        support.append(article_link(articles, item['article']) + f' (<span>{ROLE_LABELS[item["role"]]}</span>)'
                       + '<p><span>Bij de stap</span> ' + step_link(data, articles, by_step[item['step']]) + '</p>'
                       + condition)
    feedback = [f'{escape(item["label"])} <span>{step_link(data, articles, by_step[item["step"]])}</span>'
                for item in phase['feedback'] if by_step[item['step']]['article'] in articles]
    return (intro + '<h4>Stappen in deze fase</h4><ol class="development-steps">' + ''.join(steps) + '</ol>'
            + ('<h4>Verdieping, hulpmiddelen en toetsen</h4>' + listed(support) if support else '')
            + ('<h4>Wanneer ga je terug?</h4>' + listed(feedback) if feedback else '')
            + onward + '<p>' + link(advice_href(data), 'Advies bij een beslissing') + '</p></details>')


def service_route(data, service):
    route = data['developmentRoute']
    phases = route['phases']
    articles = article_lookup(data)
    if service == 'bedrijfsplan':
        shortcuts = ''.join('<li>' + link('#fase-' + phase['id'], phase['label'], accessible_label=phase['label'] + ' · Fase · Overzicht') + '</li>' for phase in phases)
        panels = ''.join(phase_panel(data, phase, number, expanded=number == 1,
                                     show_service_link=phase['service'] != service)
                         for number, phase in enumerate(phases, 1))
        return ('<section class="section container development-route" id="ontwikkelroute"><h2>Ontwikkelroute voor je bedrijfsplan</h2>'
                '<p>Begin met een idee of kies de fase waarin je nu zit. Leg per stap je bevindingen, aannames en open vragen vast. '
                'Gebruik nieuwe informatie om eerdere keuzes aan te scherpen.</p>'
                '<div class="button-row">' + link(articles['bedrijfsidee-uitwerken']['file'], 'Begin met je bedrijfsidee', 'button secondary')
                + article_link(articles, 'ondernemingsplan-maken', 'Lees het algemene stappenplan')
                + article_link(articles, 'ondernemingsplan-voorbeeld', 'Bekijk het uitgewerkte voorbeeld en template') + '</div>'
                '<ol class="development-jump">' + shortcuts + '</ol>'
                + panels + '</section>')
    if service == 'analyse':
        index, market = next((i, phase) for i, phase in enumerate(phases) if phase['id'] == 'markt')
        panel = phase_panel(data, market, index + 1, expanded=True)
        links = [phase_navigation_link(data, item) for item in (phases[0], phases[index - 1], phases[index + 1], phases[index + 2])]
        return ('<section class="section container development-route"><h2>Van onderzoeksopzet naar marktbeeld</h2>'
                '<p>Gebruik het productconcept en de voorlopige haalbaarheid als startpunt. Onderzoek eerst de omgeving, '
                'betrokken partijen en alternatieven. Gebruik die bevindingen om doelgroep, markt en potentieel in kaart te brengen. '
                'De SWOT vat de onderbouwde conclusies samen.</p><p>Bij de vijf analyses uit het Variana-pakket staat een label. '
                'De andere stappen en methoden helpen je zelfstandig onderzoek opzetten, verdiepen en toetsen.</p>'
                + panel + '<h3>Aansluitende ontwikkelfasen</h3>' + listed(links) + '</section>')
    steps = []
    for item in route['advice']:
        links = [article_link(articles, article) for article in item['articles'] if article in articles]
        steps.append(f'<li id="advies-{item["id"]}"><h3>{escape(item["label"])}</h3><p>{escape(item["description"])}</p>'
                     + listed(links) + '</li>')
    return ('<section class="section container development-route" id="adviesroute">'
            '<h2>Van beslisvraag naar onderbouwd advies</h2><p>Gebruik deze route bij een concrete afweging in elke fase van je bedrijfsplan.</p>'
            '<ol class="development-steps">' + ''.join(steps) + '</ol><p>'
            + link('bedrijfsplan.html#ontwikkelroute', 'Ga naar de bedrijfsplanroute') + '</p></section>')


def article_route(data, article):
    route = data['developmentRoute']
    articles = article_lookup(data)
    phases = route['phases']
    sequence = [(phase, step) for phase in phases for step in phase['steps'] if step['article'] in articles]
    positions = {step['id']: i for i, (_, step) in enumerate(sequence)}
    groups = []
    for number, phase in enumerate(phases, 1):
        steps = [step for step in phase['steps'] if step['article'] == article['id']]
        support = [item for item in phase['support'] if item['article'] == article['id'] and item['step'] in positions]
        if not (steps or support):
            continue
        phase_label = phase_navigation_link(data, phase)
        for step in steps:
            index = positions[step['id']]
            previous = step_link(data, articles, sequence[index - 1][1]) if index else ''
            following = step_link(data, articles, sequence[index + 1][1]) if index + 1 < len(sequence) else ''
            auxiliary = [article_link(articles, item['article']) for item in phase['support']
                         if item['step'] == step['id'] and item['article'] in articles]
            groups.append(f'<section class="development-context" id="stap-{step["id"]}"><p class="knowledge-category-label">'
                          f'<span>Fase</span> {number} · {phase_label} · <span>Stap</span> {index + 1} · <span>{ROLE_LABELS[step["role"]]}</span></p>'
                          f'<h3>{escape(step["label"])}</h3><dl class="development-io"><dt>Invoer</dt><dd>{escape(step["input"])}</dd>'
                          f'<dt>Leg vast</dt><dd>{escape(step["output"])}</dd></dl><div class="development-next">'
                          + (f'<div><strong>Vorige stap</strong>{previous}</div>' if previous else '')
                          + (f'<div><strong>Volgende stap</strong>{following}</div>' if following else
                             '<div>' + article_link(articles, 'ondernemingsplan-voorbeeld', 'Vergelijk met het uitgewerkte voorbeeld') + '</div>')
                          + '</div>'
                          + ('<h4>Verdiepingen en toetsen voor deze stap</h4>' + listed(auxiliary) if auxiliary else '')
                          + ('<h4>Wanneer ga je terug?</h4>' + listed([
                              escape(item['label']) + ' ' + step_link(data, articles, sequence[positions[item['step']]][1])
                              for item in phase['feedback'] if item['step'] in positions]) if phase['feedback'] else '')
                          + '</section>')
        for item in support:
            step = sequence[positions[item['step']]][1]
            condition = f'<p>{escape(item["condition"])}</p>' if item.get('condition') else ''
            groups.append(f'<p><span>{ROLE_LABELS[item["role"]]}</span> · {phase_label} · <span>Bij de stap</span> '
                          + step_link(data, articles, step) + '</p>' + condition)
    advice = [link(data['services']['adviesrapport']['file'] + '#advies-' + item['id'], item['label'])
              for item in route['advice'] if article['id'] in item['articles']]
    if advice:
        groups.append('<h3>Waar dit helpt in de adviesroute</h3>' + listed(advice))
    return ('<nav class="development-route article-development" aria-labelledby="article-route-title">'
            '<h2 id="article-route-title">Dit artikel in de ontwikkelroute</h2>' + ''.join(groups)
            + '<div class="button-row">' + link('bedrijfsplan.html#ontwikkelroute', 'Bekijk de volledige bedrijfsplanroute')
            + link(advice_href(data), 'Advies bij een beslissing') + '</div></nav>')
