# Variana — verkoperscodes en bestellen op factuur

## Nederlands en Engels

De casusomgeving deelt de taalkeuze en het compacte Engelse woordenboek van de website (`assets/js/i18n.js` en `assets/i18n/en.json`). De ingang `/casus/?lang=en` geeft de taal door; wisselen van taal bewaart de ingevulde velden. De tekst van de oorspronkelijke casus wordt niet vertaald of aangepast.

Nieuwe Engelstalig bevestigde aanvragen bewaren de getoonde Engelse voorwaarden en verklaringen en krijgen Engelse klantmails en een Engelse bestelbevestiging. Bestaande bevestigde aanvragen behouden hun vastgelegde taal en mailinhoud. De canonieke catalogus, tarieven, onderzoeksinstructies, toegangscontrole, registratie en uitvoering veranderen niet door een taalkeuze. `Locale.gs` bevat de versiegebonden weergave van de bevestigingen; behoud bestaande weergaveversies voor reeds aanvaarde aanvragen.

Bouw na een wijziging in vertalingen of voorwaarden eerst `node beheer/sync-legal.mjs`, daarna `node apps/casus-google/build.mjs` en `python beheer/build.py`. Publiceer het gedeelde woordenboek en script vóór de bijbehorende Apps Script-versie. Werk dezelfde bestaande implementatie bij met de gegenereerde `Portal.gs` als `Code.gs` en `Page.html` als `Page`. Voeg geen scopes toe en wijzig geen Script Properties of triggers voor deze vertaling.

**Actuele uitbreiding van 14 december 2026:** [Direct afnemen](DIRECT-AFNEMEN.md) beschrijft de nieuwe doelgroep-/productkeuze, bevestigde negen tarieven, twee werkdagen levertijd en de twee door Randy gevraagde akkoordverklaringen. De oudere bouwbeschrijving hieronder beschrijft ook de oorspronkelijke blauwdrukroute en dient als historie; bestaande aanvaarde orders behouden die oorspronkelijke momentopnamen.

De bestaande website blijft op GitHub Pages. `/casus/` opent dezelfde Apps Script-webapp. De bestaande eenmalige verkoperscodes blijven werken, met dezelfde verkoperstoerekening en zonder nieuwe betaalstap.

Deze uitbreiding voegt één product toe: bedrijfsplan/blauwdruk. De drie doelgroepen hebben verschillende prijzen vanwege de complexiteit. Definitief bestellen schept een betalingsverplichting; facturatie volgt handmatig achteraf. **Geen Mollie, incasso of automatische betaling.** Geen automatische resultaatmail. De agentversie wordt uit de bestaande Script Property gelezen; de fallback voor een nieuwe installatie is 9. De bestaande Claude-startparameters en oorspronkelijke vraag blijven gelijk.

## Status van deze wijziging

De nieuwe route is standaard **uit**. Een ingelogde beheerder kan uitsluitend een besloten proef doen: die gebruikt een lokale serverstub, geen echte Claude-sessie, mail of factuur. De productieomgeving is hiermee nog niet bijgewerkt. Dit is geen bewijs van een uitgevoerde webapp- of afleverproef.

Randy heeft TWOC B.V. (The Wind Of Change), KvK 54288509, Domburglaan 28, 2554 AR Den Haag, btw-id NL858804335B01 en een betalingstermijn van 14 kalenderdagen bevestigd. Live activering vereist nog goedgekeurde exacte teksten, een werkende mailverzendverbinding en periodieke verwerking. Er is geen mailaccount, betaald abonnement of DNS-wijziging aangemaakt. Randy heeft expliciet toestemming gegeven de gratis Resend-variant in te richten. Het account, de afzenderverificatie en de sleutel moeten nog worden aangesloten. Het bestaande Google-eigenaarsaccount met extern mailadres wordt niet stilzwijgend naar Gmail omgezet.

## Prijzen

| Doelgroep | Exclusief btw | 21% btw | Inclusief btw |
| --- | ---: | ---: | ---: |
| Start-up / scale-up | € 1.500 | € 315 | € 1.815 |
| MKB | € 3.500 | € 735 | € 4.235 |
| Enterprise | € 12.500 | € 2.625 | € 15.125 |

Alle bedragen worden servermatig in gehele centen berekend. Alleen Nederlandse factuuradressen met reguliere Nederlandse btw worden ondersteund; afwijkingen gaan naar een persoonlijke offerte. Geen verplicht KvK-nummer voor starters. De klant kiest zelf zakelijk of particulier, onafhankelijk van doelgroep.

## Registratie en eenmalige uitvoering

`Bestellingen` wordt als aparte privé tab aan hetzelfde register toegevoegd zodra de eerste toegestane conceptbestelling wordt bewaard. Bestaande `Codes` en `Gebruikers` blijven behouden. Elk orderrecord bevat prijs-, factuur-, invoer-, voorwaarden- en akkoordmomentopnamen, één factuurtaak en een duurzame verzendwachtrij. De oorspronkelijke vraag blijft verdeeld over acht JSON-cellen; er worden geen spreadsheetformules uitgevoerd.

De browser maakt een herhaalbare indieningssleutel. Een concept is dertig minuten geldig; aanpassen begint een nieuwe samenvatting. Een definitieve opdracht wordt onder dezelfde globale lock opgeslagen, geflusht en teruggelezen. Pas nadat de orderbevestiging door de maildienst is geaccepteerd, wordt de bestaande centrale casusreservering gebruikt. Daarna volgt hoogstens één POST naar Claude. Ontbrekend of onzeker antwoord geeft geen automatische herstart. Bestaande sessies kunnen uitsluitend door de beheerder met een GET en overeenkomende `portal_request_id` worden gekoppeld.

Online bestellingen hebben geen verkoper en worden niet meegenomen in verkoperscommissies. De factuurtaak is een administratieve opdracht voor Randy, geen uitgegeven fiscale factuur. Randy kan een werkelijk uitgereikt factuurnummer registreren. Bij een herroepingsverzoek gaat de factuurtaak op `on_hold` voor persoonlijke beoordeling; eventuele kosten of correcties worden buiten de automatisering vastgesteld.

Een geheim token geeft toegang tot één bestelstatus en bevestiging; e-mailadressen zijn geen toegangssleutels. De statuslink gebruikt een URL-fragment. Deel die link niet openbaar. De bijgewerkte GitHub-doorverwijspagina bewaart alleen de gevalideerde statusfragmenten, zonder ze aan querystrings of logging toe te voegen.

## Directe uitvoering en herroeping

Zakelijke opdrachtgevers bevestigen hun bevoegdheid en een definitieve opdracht tot directe uitvoering, met uitsluiting van annulering behoudens wettelijke rechten.

Consumenten hebben een afzonderlijke keuze voor onmiddellijke of uitgestelde uitvoering. Onmiddellijk uitvoeren vereist drie afzonderlijke, niet vooraf aangevinkte bevestigingen: uitdrukkelijk verzoek om te starten, informatie over evenredige kosten bij herroeping, en erkenning van verval van het herroepingsrecht **na volledige uitvoering**. Alleen de start veroorzaakt geen verval. Volledige uitvoering wordt pas na werkelijk gecontroleerde en geleverde dienstverlening handmatig vastgelegd.

Zonder onmiddellijke uitvoering begint het werk na de veertiendaagse bedenktijd. De laatste dag wordt waar nodig verlengd voor weekend- en Nederlandse feestdagen; de datumgrens volgt Europe/Amsterdam, inclusief zomertijd. Koop ongedaan maken vereist geen account. Een verzoek wordt duurzaam met datum en referentie opgeslagen en bevestigd; nog niet gestart werk wordt geblokkeerd. Ook late verzoeken worden bewaard voor handmatige beoordeling.

Bronnen voor de conceptinrichting: [ACM bedenktijd](https://www.acm.nl/nl/verkoop-aan-consumenten/klantenservice/bedenktijd), [termijnen en feestdagen](https://www.rijksoverheid.nl/documenten/vraag-en-antwoord/bescherming-van-consumenten/zijn-feestdagen-van-invloed-op-een-termijn-waarbinnen-ik-moet-reageren-of-betalen). De bedrijfsgegevens komen uit Randy’s opgave van 12 december 2026. Die vervangen de oudere, eerder gevonden gegevens op twoc.nl. Randy heeft bevestigd dat de verkeerd gelezen B’s in het aangeleverde btw-id cijfers 8 zijn. De oude TWOC-voorwaarden zijn niet overgenomen of geactiveerd.

## Achtergrondtaak en mail

Eén gedeelde vijfminutentrigger `processInvoiceQueue_` verwerkt maximaal één order per uitvoering. Hij herstelt bevestigde opdrachten na een gesloten browser en ontbrekende startmeldingen na een crash. Onderzoek zelf blijft buiten Apps Script in Claude doorlopen. Definitieve POST-reserveringen worden nooit opnieuw verstuurd.

Mailverzending gebruikt vaste gebeurtenissleutels en onveranderlijke berichtinhoud. De Resend-adapter herhaalt alleen binnen minder dan 24 uur met dezelfde idempotentiesleutel; daarna is handmatige controle nodig. Een provideracceptatie is geen bewijs van inboxaflevering. Orderbevestigingen bevatten de volledige contractteksten, oorspronkelijke vraag, verklaringen en het modelformulier. Geen onderzoeksresultaten worden per mail verstuurd. De afzender moet eerst geverifieerd zijn; sleutels blijven uitsluitend in Script Properties.

## Bouwen, testen en plaatsen

```sh
node apps/casus-google/build.mjs
node --test apps/casus-google/test.mjs apps/casus-google/orders.test.mjs
```

De oorspronkelijke twintig code-route-scenario's en de nieuwe order-/hostscenario's gebruiken uitsluitend geheugenadapters en stubs. Ze verifiëren onder meer prijsberekening, rechten, herhaalde indiening, onzekere start, consumententoestemmingen, bedenktijd, herroeping, gescheiden registratie, mail-idempotentie en herstel door de periodieke taak. Er zijn geen externe sessies of berichten verstuurd. Browserweergave en echte mailaflevering moeten nog worden gecontroleerd.

`build.mjs` combineert `Core.gs`, `Code.gs`, `OrderPolicy.gs`, `Orders.gs` en `OrderHost.gs` tot `Portal.gs`. `Page.base.html` en `OrderUI.js` vormen `Page.html`. Bewerk de bronbestanden; genereer daarna de twee publicatiebestanden opnieuw.

De casusomgeving gebruikt het bestaande Variana-logo (`https://variana.nl/assets/images/variana-mark.png`), het woordmerk met ondertitel, de Segoe UI/Aptos-lettertypen en dezelfde marineblauwe, turquoise en staalblauwe kleuren als de website. `Portal.css` bevat de huisstijl en de formulier-, status- en beheerweergaven; `build.mjs` voegt deze stijl in `Page.html` in. De juridische bedrijfsnaam, prijzen en bestaande bestel- en coderoutes veranderen hierdoor niet.

Voor plaatsing: bewaar een veilige back-up van broncode én register. Plaats `Portal.gs` als het bestaande Apps Script-bestand `Code.gs` en `Page.html` als `Page`. Voeg de modules niet óók als losse bestanden toe. Behoud alle bestaande Script Properties, vooral `APP_SECRET`, `REGISTER_ID`, `CLAUDE_API_KEY`, `AGENT_VERSION=9` en `LIVE`. Gebruik nooit opnieuw de installatieprocedure bij deze update.

Het manifest behoudt de bestaande drie Google-scopes. Stel in de bestaande Apps Script-interface onder Triggers precies één tijdgestuurde vijfminutentaak voor `orderQueueTrigger` in; de toepassing vraagt geen programmatisch beheerrecht voor triggers. De taak meldt na een geslaagde geplande uitvoering een heartbeat. Openbaar bestellen is uitsluitend beschikbaar bij een heartbeat van minder dan twintig minuten oud. Een gewone browser- of statusaanroep kan deze heartbeat niet instellen. Werk dezelfde bestaande implementatie bij zodat de publieke URL gelijk blijft. Zet de nieuwe route nog niet openbaar aan. Voer eerst een besloten proef uit en controleer daarbij dat de bestaande code-ingang bereikbaar blijft. Plaats `casus-index.html` als `/casus/index.html` om beveiligde statusfragmenten door te geven. Wijzig geen hoofdpagina, hosting of DNS.

Voor live activering: sla de gecontroleerde bedrijfsgegevens op, laat Randy de resulterende teksten goedkeuren, verifieer mailaflevering en installeer één gedeelde trigger. Het beheerformulier controleert de exacte teksthash opnieuw vóór inschakelen. Als teksten of bedrijfsgegevens wijzigen, is een nieuwe goedkeuring vereist. Oude orders behouden hun aanvaarde momentopnamen. Gebruik een echte betaalde Claude-test alleen als Randy die zelf uitvoert of expliciet toestaat.

De reeds bevoegde Google-eigenaar kan via een aparte knop een gewone achtuursbeheersessie openen, uitsluitend wanneer de actieve Google-identiteit exact de bestaande eigenaar is en het bestaande beheerdersaccount actief is. De effectieve uitvoerderidentiteit wordt hiervoor nooit gebruikt. De anonieme hostingproef controleert expliciet dat een verzoek zonder Google-credentials niet als eigenaar geldt. Andere beheerders en verkopers behouden de bestaande wachtwoordlogin. Een proefmailknop verstuurt uitsluitend een technische controle aan het eigen Variana-adres; herhaalde klikken met dezelfde sleutel versturen geen tweede mail.

De publiek benoemde GUI-triggerfunctie `orderQueueTrigger` controleert eerst de actieve Google-eigenaar en roept daarna de private worker aan. Een anonieme browseraanroep met een vervalst triggerobject wordt geweigerd. Controleer vóór openbaar activeren de werkelijke geplande uitvoering en de recente heartbeat; een succesvolle configuratie alleen is onvoldoende.

## Wachten op Claude-tegoed

Een expliciete HTTP 400 `invalid_request_error` met de melding dat het Claude-tegoed te laag is, zet een online bestelling op `waiting_credit`. De bestaande vijfminutentaak probeert deze afwijzing opnieuw: dezelfde bestelling, oorspronkelijke vraag, casusreferentie, agentversie, prijs en factuurtaak blijven behouden. De reservering wordt vóór iedere controlepoging duurzaam op `submitting` gezet. Alleen een nieuwe expliciete tegoedafwijzing geeft opnieuw toestemming voor een automatische poging. Time-outs, verbindingsfouten, een ontbrekend sessienummer en andere afwijzingen stoppen die automatische hervatting. Een crash na reservering geeft evenmin een nieuwe POST.

`ORDER_CLAUDE_CREDIT_HOLD` meldt dat de verwerking wacht op tegoed; openbaar bestellen blijft beschikbaar volgens Randy's instructie. De startpagina, het formulier en de samenvatting tonen de wachtrij. Een nieuwe klant bevestigt deze bekende wachttijd afzonderlijk vóór de definitieve bestelling. Het serverregister en de duurzame bevestiging bewaren dit akkoord; oude contracten veranderen niet. Na een geslaagde start verdwijnt de wachtrijmelding. De verkoperscode-ingang blijft bestaan. Er wordt geen tegoed gekocht en automatisch opwaarderen wordt niet gewijzigd.

Oudere afgewezen aanvragen zonder bewaarde HTTP-status kunnen uitsluitend door de beheerder na expliciete controle van de Claude-sessielijst en het saldo in deze wachtrij worden gezet. Dat staat één verificatiepoging toe. Zonder de specifieke tegoedmelding volgen geen verdere automatische pogingen. De klant ziet dat de bestelling bewaard is en automatisch wordt hervat; bij een geslaagde start volgt de bestaande startbevestiging. Een herroeping terwijl nog niet gestart werk op tegoed wacht, blokkeert de hervatting.


## Optionele iframe-weergave — voorbereiding 25 december 2026

Doel: uitsluitend de zichtbare klant-URL behouden als `https://variana.nl/casus/`. De bestelprocedure, Google RPC, tarieven, contracten, verkopers, beheer, register en Claude-verwerking blijven ongewijzigd. Geen Cloudflare, DNS-wijziging of nieuwe backend.

De standaard ingang blijft rechtstreeks doorverwijzen. Test de optionele weergave via `https://variana.nl/casus/?iframe=1`; `?iframe=0` kiest altijd de oorspronkelijke Google-ingang. De testpagina blijft verborgen tot een gecontroleerde postMessage-handshake met het echte top-level variana.nl-venster is afgerond. Alleen een geldige, expliciete embed-aanvraag krijgt ALLOWALL. De reguliere Google-route behoudt de oorspronkelijke X-Frame-Options-instelling. Dit is een aanvullende client-side bescherming; browserintegratie en clickjackingbescherming moeten nog worden getoetst, niet als bewezen worden beschouwd.

**Eenmalige actie door de Apps Script-eigenaar:** maak een veilige back-up van de werkelijk actieve Google-code. Vervang uitsluitend de bestaande functie `doGet(e)` in het actieve Code.gs-bestand door de volledige inhoud van [iframe-doGet.txt](iframe-doGet.txt). Dit bevat ook twee helperfuncties. Controleer eerst of de oude doGet overeenkomt met de huidige bron. Voeg geen extra doGet toe; laat alle overige functies, Script Properties, Page.html, scopes, triggers en bestaande implementatie-URL intact. Maak in Beheren van implementaties een nieuwe versie van dezelfde webapp. Gebruik niet de oude volledige Portal.gs als de actuele productiecode afwijkt.

Test daarna de iframe-ingang zonder een echte bestelling te plaatsen: laden/taalwissel, codeformulier, bestaand statusfragment en download, terug naar website, directe fallback, mobiel, Safari/Firefox/Chrome, en weigering vanuit een ander top-level domein. Controleer dat statusfragmenten niet in querystrings/referrers staan, dat de vorige Google-route en beheer blijven werken en dat er geen verlies van bestaande sessies wordt veroorzaakt. Browseropslag kan bij third-party iframes anders worden gepartitioneerd of geblokkeerd; eerdere sessies kunnen via de zichtbare rechtstreekse link worden voortgezet. Dien een reeds begonnen casus niet opnieuw in. Voer een besloten proef uit voor bevestigen/herroepen voordat echte klanten de iframe-route gebruiken. Er is geen echte bestelling of Google-deployment uitgevoerd met deze wijziging.

Pas na een geslaagde acceptatietest `EMBED_BY_DEFAULT` in beide identieke ingangsbestanden (`casus/index.html`, `apps/casus-google/casus-index.html`) aan naar `true`. Bij mislukte insluiting valt de standaardroute terug naar de rechtstreekse URL. Rollback: zet deze vlag terug naar false, en indien gewenst herpubliceer de vorige Apps Script-versie. De oorspronkelijke statuslinks blijven behouden.
