# Variana Kennisbank — inrichting en publicatie

De basis is de aangeleverde **SEO-strategie Variana – kennisbank en zoekwoordenarchitectuur**. Er zijn geen nieuwe artikelen geschreven. De artikelen behouden hun canonieke URL en thematische categorie. De ontwikkelroute voegt hier een tweede, methodologische ingang aan toe.

## Structuur

`/kennisbank/` is het centrale overzicht met ingangen voor naslag, zelfstudie en werken aan je onderneming. `/kennisbank/leer-en-ontwikkelroute/` verbindt tien afzonderlijke fasepagina’s. De acht categorieën hebben een eigen adres onder `/kennisbank/<categorie>/`. Het hoofdmenu en de footer verwijzen naar de kennisbank; `/blog/` en `/blog.html` blijven als doorverwijzing bestaan. Nieuwe artikelen gebruiken bij voorkeur `/kennisbank/<categorie>/<onderwerp>/`.

`beheer/kennisbank.json` bevat:

- `categories`: de acht categorieën, hun hoofddienst en gerelateerde categorieën.
- `services`: de drie commerciële bestemmingen en bijbehorende zoekwoordgroepen. De bestaande adressen `/bedrijfsplan/`, `/analyse/` en `/adviesrapport/` blijven leidend. Er komen geen extra commerciële pagina’s voor synoniemen.
- `intentGroups`: één bestemming per groep zoekwoorden met dezelfde zoekintentie. Informatieve artikelen en commerciële pagina’s hebben verschillende rollen.
- `articles`: gepubliceerde artikelen met categorie, kaarttekst, gerelateerde artikelen en bijbehorende diensten.
- `planned`: uitsluitend interne onderwerpreserveringen. Deze maken geen artikelpagina, link in de publieke navigatie of sitemapvermelding aan.

De eerste 38 onderwerpreserveringen komen uit de expliciet genoemde onderwerpen in de aangeleverde tekst. Bij publicatie verhuist een onderwerp van `planned` naar `articles`. Het daarin genoemde Excel-bestand met 80 artikelvoorstellen, 337 zoekwoorden en 631 linkvoorstellen ontbreekt. Die aantallen, de overige titels en verbindingen zijn daarom niet ingevuld of als onderzocht gepresenteerd. Zoekvolume en prioriteiten zijn nog niet kwantitatief gevalideerd.

## Een aangeleverd artikel toevoegen

1. Controleer in `intentGroups` en `planned` welke zoekintentie en URL al zijn gereserveerd. Voeg geen tweede artikel voor dezelfde intentie toe.
2. Sla uitsluitend de aangeleverde en goedgekeurde artikelinhoud op in `beheer/paginas/`. Gebruik één H1 en een echt `<article>`-element. Behoud duidelijke tussenkoppen en onderbouwde bronverwijzingen.
3. Voeg de paginametadata toe aan `beheer/pages.json`: unieke `title`, `description`, `body_file` en de vaste `url`. Bestandsnamen voor het beheer blijven vlak, bijvoorbeeld `kennis-ondernemingsplan-maken.html`; `url` mag een genest kennisbankadres bevatten.
4. Verplaats de bijbehorende reservering van `planned` naar `articles`. Gebruik `status: published` pas bij publicatie. Vul `file`, `label`, `summary`, `category`, `related` en `services` in. Pas eventuele `intentGroups`-doelen van `planned:<id>` aan naar `article:<id>`.
5. Neem waar inhoudelijk passend links op naar andere gepubliceerde artikelen, de passende dienst en de bestaande rapportlezer (`/#concurrentieanalyse` of `/#omgevingsanalyse`). Link niet naar een nog niet gepubliceerd onderwerp. Er worden geen rapportkopieën aangemaakt.
6. Voeg de Engelse vertaling toe aan het bestaande compacte catalogusbestand `assets/i18n/en.json`.
7. Draai `python beheer/build.py`, `python beheer/controle_kennisbank.py`, `python beheer/controle_seo.py` en `node beheer/controle_urls.cjs`. Controleer daarna desktop, mobiel en beide talen en publiceer de gegenereerde bestanden samen met de bron.

De bouwstap verzorgt de categorieoverzichten, uitklapbare zijbalk, gerelateerde artikelen, verwijzingen vanaf dienstpagina’s, canonieke adressen, broodkruimelgegevens en sitemap. Categorieën zonder gepubliceerde artikelen krijgen `noindex, follow` en blijven buiten de sitemap; zodra er inhoud is vervalt dat automatisch. Concepten worden nooit opgenomen in de gepubliceerde pagina-inventaris. Publiceer nooit eerder gepubliceerde artikelen als concept zonder ook hun al bestaande uitvoerbestanden en inkomende links zorgvuldig af te handelen.

Er is geen CMS, externe zoekdienst of nieuwe dependency nodig. De build maakt een lokale zoekindex uit titels, samenvattingen, zichtbare artikeltekst, toegewezen zoekwoorden en vraagvarianten. De browser laadt de index zodra iemand zoekt. De voortgangsmarkeringen staan alleen in de lokale browseropslag. Zonder JavaScript blijven alle artikelen en categorieën bereikbaar. De bestaande taal- en licht/donkerkeuze blijven beschikbaar.

## Technische bronnen

- [Google: canonieke adressen en consistente interne links](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)
- [Google: broodkruimelstructuur](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb)

## Ontwikkelroute

`developmentRoute` in `beheer/kennisbank.json` bevat de tien fasen, de adviesroute en de koppeling met het commerciële analysepakket. Gebruik artikel-ID’s uit `articles`. Geef elke toepassing een stabiele stap-ID. Dezelfde artikel-ID mag in meerdere fasen voorkomen. De generator gebruikt verschillende ankers voor die toepassingen en behoudt één artikelpagina.

De volgorde van de fasen en hun stappen bepaalt de links naar de vorige en volgende stap. Verdiepingen, hulpmiddelen en aanvullende toetsen verwijzen naar de stap waarvoor ze dienen. Feedback verwijst naar de stap die je opnieuw moet bekijken. De adviesroute is vanuit iedere fase bereikbaar. `development_route.py` verzorgt de routeoverzichten op de dienstenpagina’s. `knowledge_journey.py` genereert de zelfstandige route en fasen, routecontext bij artikelen, de vaste koppelingen naar uitleg en toepassing en de zoekindex. `knowledge_renderer.py` koppelt die onderdelen aan de thematische kennisbank.

Wijs bij publicatie ieder nieuw artikel een rol toe in de route. Voeg de Engelse tekst toe aan de bestaande vertaalcatalogus en draai de kennisbankcontrole. Geplande artikelen krijgen pas een publieke link bij publicatie.

Bestaande ankers blijven behouden als een processtap naar een andere fase verhuist. Vul bij iedere fase een doel, uitvoervolgorde en resultaat in. Werk bestaande vakinhoud bij in het bronartikel. Gebruik de fasepagina om de samenhang met andere artikelen te beschrijven.
