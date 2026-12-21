# Vindbaarheid en meting

De website blijft statisch, met dezelfde afbeeldingen en publieke adressen. De build maakt een sitemap voor de 25 inhoudspagina's en een robots.txt met sitemapverwijzing. Oude bestandsadressen blijven bruikbaar en verwijzen via hun canonical naar het publieke adres. De casusomgeving is een formulierdoorverwijzing met noindex en staat niet in de sitemap.

## Huidige stand

- De publieke Google-ID's in `assets/js/config.js` zijn leeg. Er wordt dus geen Google-tag geladen en geen bezoek gemeten.
- Google Search Console is al actief voor de domeinproperty `sc-domain:variana.nl`. Er stonden bij controle nog geen ingediende sitemaps. Hiervoor is geen extra verificatiecode in de website nodig.
- In het gekoppelde Semrush-account is project **Variana website** aangemaakt voor variana.nl, project-ID **32452116**. Het inrichten van de audit via de koppeling is afgewezen wegens ontbrekend API-tegoed. Er is via deze koppeling geen scan gestart en geen auditresultaat beschikbaar.
- De lokale controle controleert 25 publieke pagina's, titels, omschrijvingen, canonicals, afbeeldingen, lokale bestanden, ankers en sitemap. Dit is geen Semrush- of Ahrefs-scan en bewijst geen zoekpositie of indexering.

## Google activeren

1. Gebruik het Google-account van Variana. Open [Analytics](https://analytics.google.com/) en maak of kies de GA4-property voor `https://variana.nl`. De openbare meet-ID begint met `G-`.
2. Open [Tag Manager](https://tagmanager.google.com/) en maak of kies de webcontainer voor Variana. De openbare container-ID begint met `GTM-`.
3. Vul beide openbare ID's in `assets/js/config.js` in. Met een GTM-ID laadt de website uitsluitend die container, zodat Analytics niet daarnaast dubbel wordt geïnstalleerd.
4. Configureer in die container één Google-tag voor de GA4-meet-ID. Gebruik uitsluitend analytische tags, schakel Google Signals en advertentiepersonalisatie uit en vereis `analytics_storage`. Zet automatische formulierinteracties in de GA4-datastream uit; de website geeft alleen een geslaagde verzending door. Controleer daarnaast dat page_location/page_referrer geen queryparameters of fragmenten bevatten. Gebruik hiervoor de hieronder genoemde vaste variabelen, niet de volledige browser-URL.
5. Maak data layer-variabelen voor `variana_page_location` en `variana_page_referrer` en gebruik die als `page_location` en `page_referrer` in de Google-tag. Maak een Custom Event-trigger voor `case_start|report_open|report_download|contact_request_sent|software_image_open` (regex) en stuur deze gebeurtenisnamen naar GA4. Voor rapporten is alleen de openbare `file_name` beschikbaar. Er worden geen ingevulde formulierwaarden doorgegeven.
6. Test de container met Preview, controleer weigeren én accepteren, en publiceer daarna de container. Controleer GA4 Realtime met een toegestane testbezoeker. Een gevulde ID alleen bevestigt nog geen werkende meting.
7. Gebruik in [Search Console](https://search.google.com/search-console/) de bestaande domeinproperty `variana.nl` en dien `https://variana.nl/sitemap.xml` in zodra het bestand is gepubliceerd. Maak geen tweede property aan.

Het accepteren van nieuwe servicevoorwaarden vereist de eigenaar. Deel geen wachtwoorden of privé-sleutels; de bovenstaande meet-ID's zijn openbaar.

## Toestemming en gegevens

De meting gebruikt basic consent mode: er worden vóór toestemming geen Google-tags geladen. Wanneer de ID's worden ingevuld, vraagt de website opnieuw toestemming via opslagversie v2. Een eerder akkoord toen er geen meting was, activeert Analytics niet. Intrekken stopt de gebeurtenisverwerking, verwijdert Analytics-cookies op dit domein en herlaadt de pagina zonder tags. Advertentietoestemmingen blijven geweigerd.

De meetcode verstuurt geen formulierinhoud, casusreferenties of geheime statuslinks. De route `/casus/` en de toepassing bij Google Apps Script vallen buiten de Google-tags van deze website. `case_start` telt alleen de klik naar de omgeving en bewijst geen bestelling of betaling.

## Controles

Voer vanuit de websitemap uit:

```text
python beheer/build.py
python beheer/controle_seo.py
node beheer/controle_urls.cjs
node --test beheer/controle_meting.cjs
```

De laatste controle test uitgeschakelde meting, toestemming, intrekken, dubbele installatie en het weglaten van queryparameters. Browsercontroles blijven nodig bij het invullen van echte ID's en bij elke wijziging in de GTM-container.

Bronnen: [Google: sitemap bouwen en indienen](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [Google: canonical-adressen](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls), [Google: basic consent mode](https://developers.google.com/tag-platform/security/guides/consent?consentmode=basic).
