# Variana — eenmalige klantcodes en casusregister

**Uitgangspunt na overleg:** de bestaande website en publicatie blijven bij voorkeur op GitHub Pages. De casusomgeving wordt apart toegevoegd en vanuit de bestaande website gelinkt. De voorbereide volledige Strato-websitekopie wordt niet geactiveerd. Een beveiligde zelfstandige casusingang is nog niet gerealiseerd; de eerdere www-route is teruggedraaid. De hieronder beschreven hoofdwebsiteverhuizing is alleen een eerdere variant en geen huidige uitvoeringsopdracht.

Zelfstandige PHP-toepassing voor Strato Hosting Basic. De toepassing is gebouwd en lokaal getest, maar nog niet bedrijfsklaar: een aparte database, installatie via HTTPS, e-mailaflevering en de eerste eigen casustest ontbreken nog. Er wordt geen SSL-abonnement afgesloten.

De poging om alleen `www.variana.nl/casus/` via Strato te bedienen is afgebroken: statische bestanden waren bereikbaar, maar PHP over HTTPS liep vast; een afzonderlijk www-A-record gaf HTTP 410. De oorspronkelijke www-CNAME naar `hariboking.github.io` is hersteld. De bestaande website blijft op GitHub Pages; het hoofddomein en mailrecords zijn niet gewijzigd. `strato-root/.htaccess` bewaart uitsluitend de mislukte routeringsproef en is geen bruikbare installatie-instructie.

Als volgende mogelijkheid wordt een afzonderlijke kopie van de volledige bestaande website op het huidige Strato-pakket voorbereid, met de toepassing onder `/casus/`. `website-root/.htaccess` en `release.php` zijn voor die voorgestelde inrichting bedoeld: `https://variana.nl/casus/`. Dit adres is nog niet live. De verhuizing van de hoofdwebsite vereist aparte toestemming. GitHub blijft de broncodebron; automatische publicatie naar Strato moet vóór de omschakeling worden ingericht en getest. De kosteloze SSL-dekking voor de hoofdnaam en www is in het Strato-account gecontroleerd, maar de volledige nieuwe inrichting is nog niet via live HTTPS bewezen.

## Gedrag en rechten

- Randy (`randy@variana.nl`) is beheerder. Simone (`simone@variana.nl`) is de eerste verkoper.
- Verkopers melden zich via een e-mailcode aan, kunnen een eenmalige klantcode maken en deze met de vaste link versturen of kopiëren. Ze kunnen geen klantregister, andere verkopers, statistieken of serverinstellingen bekijken.
- Randy beheert verkopers, kan toegang intrekken/herstellen, codes intrekken of een ongebruikte browserreservering vrijgeven, alle casussen bekijken, verkopen per verkoper tellen en de agentversie of API-sleutel wijzigen.
- Klanten gebruiken geen account. Een aankoopcode opent één formulier. Het formulier vraagt naam, e-mail, optioneel organisatie, casustitel en oorspronkelijke omschrijving.
- Eén bevestigde Claude-sessiestart maakt precies één verkoopregistratie. Code-uitgifte, openen en e-mailen tellen niet als verkoop.
- Er zijn geen prijzen, commissieberekeningen, betaalfuncties of resultaatmails. De bestaande Claude-agent schrijft resultaten naar de bestaande Drive-omgeving; inhoudelijke voortgang wordt niet uit een geslaagde sessiestart afgeleid.

## Installeren op Strato

Vereist: PHP 8.2 of nieuwer, PDO MySQL, cURL, OpenSSL, native PHP `mail()`, MySQL/InnoDB en HTTPS. Geen Composer of Node nodig op de server.

1. Bereid een aparte webspacemap `variana-website-kopie` voor. Plaats daar de ongewijzigde bestaande statische website, `website-root/.htaccess` als `.htaccess`, en een submap `casus` met uitsluitend de runtimebestanden: `index.php`, `lib.php`, `view.php`, `install.php`, `schema.php`, `release.php`, `preflight.php`, `app.css`, `app.js`, `.htaccess` en `private/.htaccess`. Upload geen tests of lokale configuratie. Behoud op latere deployments altijd de bestaande `casus/private`-inhoud. Een kopie op webspace verandert de live website niet.
2. Controleer de kopie en richt publicatie vanuit GitHub in. Schakel het hoofddomein uitsluitend om na aparte toestemming van Randy, met een vastgelegde terugval naar de huidige GitHub-inrichting. Houd bestaande mailrecords en de oude WordPress-database intact. Controleer daarna HTTPS, alle bestaande websitepaden, PHP-uitvoering en dat `/casus/private/` en `/casus/lib.php` niet bereikbaar zijn. Stuur geen wachtwoorden of API-sleutel via het onbeveiligde Master-ID-adres. `preflight.php` toont daar uitsluitend niet-geheime modulevlaggen en verdwijnt automatisch na installatie.
3. Maak een aparte MySQL-database aan. Gebruik de bestaande WordPress-database niet. Bewaar het databasewachtwoord in een wachtwoordbeheerder.
4. Open het casusadres. De eerste inrichting is gebonden aan `randy@variana.nl`, een kort geldige code uit de mailbox en dezelfde browsersessie. Er is geen openbaar te kiezen beheeraccount.
5. De beheerder voert de eigen databasegegevens en bestaande Claude API-sleutel in het HTTPS-formulier in. Wachtwoorden en sleutels gaan niet door de chat of GitHub. De installatie controleert met een GET de bestaande agent op versie 8, maakt de tabellen en accounts aan en bewaart de configuratie in `private/config.php`.
6. Casusstarts staan aanvankelijk uit. De beheerder kan ze bij Instellingen inschakelen; opslaan controleert opnieuw de verbinding zonder een casus te starten.
7. Laat Randy zelf één testcode maken, de e-mail ontvangen en een eigen testcasus indienen. Controleer de sessiemetadata, de verkoopregistratie en daarna de nieuwe Drive-casusmap en inhoud. De installatie- en verbindingstests starten geen betaalde sessies.

Mail wordt aangeboden via PHP `mail()` op de Strato-server, met het bestaande Variana-adres als vaste afzender. De applicatie vraagt geen mailboxwachtwoorden. Controleer daadwerkelijke ontvangst en spammap bij de eerste aanmelding. Een succesvolle `mail()`-aanroep bewijst acceptatie voor verzending, niet aflevering; de interface benoemt dit onderscheid.

De globale Strato-PHP-versie staat op 8.4. De bestaande webspace-root heeft `legacy-root/.htaccess` om oude PHP-inhoud op de oorspronkelijke 8.0-handler te houden; de nieuwe toepassing kiest expliciet 8.4. De Master-ID-controle bevestigde PHP 8.0.30 op de oude root en 8.4.28 met PDO MySQL, cURL en OpenSSL in de toepassingsmap. Dit is geen bewijs dat de live HTTPS-toepassing al werkt.

## Datamodel en eenmaligheid

`vp_users`, `vp_login_codes`, `vp_rate_limits`, `vp_vouchers`, `vp_cases`, `vp_sales` en `vp_audit` staan in één aparte database. Verkopers krijgen een vaste ID; toeschrijving wordt uit de ingelogde identiteit bepaald en kan niet door klantvelden worden gewijzigd.

De klantcode bevat 24 onafhankelijk willekeurige tekens. Zoekcontrole gebruikt een HMAC; voor het tonen en opnieuw versturen blijft de code daarnaast versleuteld aanwezig. Na een geslaagde start wordt die versleutelde kopie verwijderd. De eerste browser claimt de code; een ongebruikt formulier kan 24 uur worden hervat. Een andere browser kan pas na die periode of na vrijgave door beheer overnemen. Uitgegeven, nog niet geclaimde codes verlopen voorlopig niet.

Iedere verzending heeft een stabiele request-ID en inhoudshash. Een InnoDB-transactie vergrendelt de voucher en bewaart een casusreservering vóór de enige POST naar Claude. Herhaling geeft dezelfde aanvraag terug. Een nieuwe request-ID kan een gereserveerde of gebruikte code niet nogmaals starten. De finale transactie bewaart sessie-ID, gebruikte code en verkoop samen. Zowel voucher als casus zijn uniek in `vp_sales`; sessie-ID is uniek in `vp_cases`.

Bij timeout, redirect, ongeldige succesrespons, serverfout of crash blijft de aanvraag geblokkeerd voor controle. Er is geen automatische POST-retry. Beheer kan een bestaande Claude-sessie alleen koppelen na GET-validatie van `metadata.portal_request_id`. Een definitieve API-weigering kan na herstel handmatig worden vrijgegeven. Een onzekere aanvraag kan niet vanuit het dashboard zomaar worden vrijgegeven; onderzoek die eerst in Claude en voer zo nodig een gecontroleerde beheermigratie uit. Bewaar de oorspronkelijke reservering als auditspoor.

## Geheimen en beveiliging

Alleen `private/config.php` bevat databasewachtwoord, app-geheim en API-sleutel. `private` wordt door `.htaccess` geblokkeerd en door Git genegeerd. De configuratie is een PHP-returnbestand; bootstrapstatus heeft een PHP-exitprefix. Schrijfbestanden krijgen beperkte bestandsrechten. De installatie wordt na configuratie automatisch uitgeschakeld. Back-up de database én het applicatiegeheim veilig samen; zonder het geheim kunnen bestaande codes niet worden gecontroleerd.

Aanmeldcodes zijn gehasht, browsergebonden, tien minuten geldig, eenmalig en hebben maximaal vijf verificatiepogingen. De server controleert rechten bij iedere aanvraag en beperkt login-, unlock-, uitgifte- en mailpogingen. Sessiecookies zijn hostgebonden, Secure, HttpOnly en SameSite=Lax; POST-formulieren vereisen CSRF-token en dezelfde Origin. API-sleutels, codes, vragen en ruwe providerfouten worden niet gelogd. De HTTP-respons gebruikt CSP en `no-store`.

Een verkoperssessie is maximaal acht uur geldig. Browserclaim en sessiebestanden worden maximaal 24 uur bewaard. Houd serverback-ups en een passende bewaartermijn voor het casusregister onder beheer van Randy; automatische verwijdering van klantdossiers is niet toegevoegd.

## Testen

```text
php tests/run.php
```

De 17 scenario's gebruiken PDO SQLite voor de repositorylogica en een geïnjecteerde Claude- en mailadapter. Ze testen onder andere eenmaligheid, attributie, browserclaims, inputbehoud, uitgeschakelde starts, API-weigering, timeout, crash, databasefout na sessiestart, herstel, rollen, OTP en HTML-escaping. Er zijn geen externe berichten of sessies.

```text
VARIANA_PHP=/path/to/php node tests/http.mjs
```

De HTTP-tests starten tijdelijk een uitsluitend op loopback luisterende PHP-server met een aparte testdatabase, vooraf aangemaakte testsessie en uitgeschakelde casusstarts. Ze controleren authenticatiegrenzen, rechten, CSRF, Origin, dubbele code-uitgifte en het klantformulier. De server wordt daarna gestopt en de tijdelijke map verwijderd. Op Windows kan `VARIANA_PHP_ARGS` aanvullende PHP-argumenten bevatten, gescheiden door `|`, bijvoorbeeld om `pdo_sqlite` en `openssl` te laden.

Deze tests vervangen geen controle van MySQL, e-mailaflevering en HTTPS op Strato. De echte casustest en Drive-controle blijven voor Randy.
