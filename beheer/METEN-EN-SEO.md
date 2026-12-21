# Vindbaarheid en meting

De website blijft statisch, met dezelfde afbeeldingen en publieke adressen. De build maakt een sitemap voor de 25 inhoudspagina's en een robots.txt met sitemapverwijzing. Oude bestandsadressen blijven bruikbaar en verwijzen via hun canonical naar het publieke adres. De casusomgeving is een formulierdoorverwijzing met noindex en staat niet in de sitemap.

## Huidige stand

- De publieke Google-ID's in `assets/js/config.js` zijn `GTM-TBHDRM2P` en `G-28SC0V9TPC`. De kosteloze webcontainer is gepubliceerd als versie 2, **Variana - meting na toestemming**. Hij bevat één Analytics-basistag, één gebeurtenistag, één afgebakende trigger en drie data layer-variabelen. Beide tags vereisen `analytics_storage`.
- De automatische detectie van aanvullende gebeurtenissen en het verzamelen van door gebruikers verstrekte gegevens zijn in de GTM-container uitgezet. De GA4-webstream heeft verbeterde meting eveneens uitgeschakeld. De websitecode bepaalt welke vijf publieke acties als gebeurtenissen worden aangeboden.
- Google Search Console is actief voor de domeinproperty `sc-domain:variana.nl`. `https://variana.nl/sitemap.xml` is ingediend en succesvol verwerkt; Google heeft 25 pagina's gevonden. Hiervoor is geen extra verificatiecode in de website nodig.
- In het gekoppelde Semrush-account is project **Variana website** aangemaakt voor variana.nl, project-ID **32452116**. Het inrichten van de audit via de koppeling is afgewezen wegens ontbrekend API-tegoed. Er is via deze koppeling geen scan gestart en geen auditresultaat beschikbaar.
- De lokale controle controleert 25 publieke pagina's, titels, omschrijvingen, canonicals, afbeeldingen, lokale bestanden, ankers en sitemap. Dit is geen Semrush- of Ahrefs-scan en bewijst geen zoekpositie of indexering.

## Google activeren

1. Gebruik de bestaande GA4-property **Variana website** voor `https://variana.nl`, met webstream-ID `16600111421` en meet-ID `G-28SC0V9TPC`. Maak geen tweede property aan.
2. Gebruik de bestaande webcontainer **Variana / variana.nl**, `GTM-TBHDRM2P`, in [Tag Manager](https://tagmanager.google.com/). Maak geen tweede container aan. De tag-installatiewizard van Analytics heeft daarnaast een eigen Google-tagcontainer aangemaakt; die wordt niet in de website geladen.
3. Vul beide openbare ID's in `assets/js/config.js` in. Met een GTM-ID laadt de website uitsluitend die container, zodat Analytics niet daarnaast dubbel wordt geïnstalleerd.
4. De basistag **GA4 - Variana website** gebruikt de GA4-meet-ID en de trigger Initialization - All Pages. Beide Analytics-tags vereisen `analytics_storage`. De meetcode zet advertentietoestemmingen op denied en `allow_google_signals` en `allow_ad_personalization_signals` op false. Automatische formulierinteracties en het verzamelen van door gebruikers verstrekte gegevens staan uit.
5. **DLV - Page location** leest `variana_page_location`; **DLV - Page referrer** leest `variana_page_referrer`. De basistag gebruikt die als `page_location` en `page_referrer`. De trigger **Variana - Publieke websiteacties** is afgebakend tot `^(case_start|report_open|report_download|contact_request_sent|software_image_open)$`. De gebeurtenistag stuurt `{{Event}}` naar GA4. **DLV - Report file** leest uitsluitend `file_name` voor de rapportparameter. Er worden geen ingevulde formulierwaarden doorgegeven.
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
