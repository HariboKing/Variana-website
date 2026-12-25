# Native klantportaal (voorbereid, NIET live)

Doel: klanten blijven op https://variana.nl/casus/; de bestaande Google-webapp blijft beschikbaar voor verkopers en beheer. Geen iframe of onbeperkte ALLOWALL. Geen wijziging van de huidige redirect, orderregistratie, tarieven, betalingsverplichting, mail, Google-eigenaar, triggers of Claude.

## Architectuur

Cloudflare Worker op uitsluitend de casusroutes serveert de vanuit de bestaande UI gebouwde pagina en de same-origin POST /casus/api. Het bestaande Apps Script blijft de enige autoriteit voor codes, orders, prijs, contracten, status en uitvoering. De Worker mag uitsluitend klantacties doorgeven; beheer, login, instellingen, testorders en triggers zijn geweigerd. De server-server verbinding gebruikt HMAC-SHA256 met een private sleutel, tijdvenster en nonce. De bestaande idempotentie blijft bepalend; transportfouten worden nooit automatisch opnieuw ingediend.

Statuslinks bewaren alleen gevalideerde order-ID en toegangstoken in het fragment. Nieuwe klantstatus en browserbinding staan in sessionStorage (niet in langdurige localStorage); klanten die een oude verkoperscode al hebben geclaimd moeten die sessie in Google afmaken. Een zichtbare link naar de oorspronkelijke omgeving blijft beschikbaar. Oude bestellinks blijven werken met hun statusfragment; controleer dit met een bestaande status in een besloten test. De native pagina heeft geen analytics of derde-partij JavaScript nodig. Er is een no-store beleid en CSP met hash van de inline scriptcode; Trusted Types zijn niet geactiveerd. Beheer blijft op Google met de bestaande beveiliging. De private sleutel en klantgegevens mogen niet worden opgenomen in GitHub of logs.

## Bouwen / tests

Vanaf de repository-root:

    node apps/casus-native/build-native.mjs
    node --test apps/casus-native/bridge.test.mjs apps/casus-google/test.mjs apps/casus-google/orders.test.mjs

De build genereert apps/casus-google/Portal.gs en Page.html en apps/casus-native/dist/portal.html en csp.txt. De bestaande productiebron mag niet worden overschreven zonder eerst de actuele Apps Script-versie met de repository te vergelijken en veilig te back-uppen.

## Plaatsingsvolgorde (door bevoegde eigenaar)

1. Maak een back-up van de werkelijk actieve Google-broncode, implementatie en register. Vergelijk met de actuele repository. Voeg alleen Bridge.gs toe aan de reeds gecontroleerde bestaande bundel (of plaats de opnieuw gegenereerde Portal.gs als de bronversies aantoonbaar aansluiten). Behoud alle Script Properties, scopes, triggers, agentversie en dezelfde bestaande implementatie-URL.
2. Genereer lokaal een cryptografisch willekeurige 32-byte sleutel, bijvoorbeeld met openssl rand -hex 32. Plaats uitsluitend via de beveiligde instellingen dezelfde sleutel als CASUS_BRIDGE_SECRET in Apps Script en Cloudflare Worker secrets. Deel geen sleutel via chat of repository. Plaats de bestaande /exec URL als APPS_SCRIPT_URL in Worker secrets. Zonder sleutel is doPost gesloten.
3. Maak een Cloudflare Worker in het eigen account. Voor een route op variana.nl moet de zone actief zijn en de betreffende DNS-record geproxied; controleer eerst SSL, huidige GitHub Pages, e-mailrecords en bestaande subdomeinen. Geen nameserver/DNS-wijziging op basis van dit document alleen. Configureer waarborgen voor klantgegevens (verwerkersafspraken, logs zonder payload, rate limiting) en controleer Worker-limieten.
4. Houd PORTAL_ENABLED=false, routes afwezig en workers.dev uit tot integratietest. Test met mocks; voer na beveiligde staging-integratie een read-only boot en bestaande statuslinktest uit. Test geen echte betaalde bestelling zonder expliciete toestemming. Controleer Nederlands/Engels, klantcodes, concept, akkoord, bevestiging, status/download, herroeping en herstel na netwerkfout. Controleer admin-login apart in de oude omgeving. Live end-to-end is niet bewezen door de unit tests.
5. Activeer pas na akkoord PORTAL_ENABLED=true en de routes variana.nl/casus/* (en exact variana.nl/casus). De huidige GitHub Pages /casus/index.html blijft intact als terugval. De Worker mag de rest van de website niet overnemen. Controleer de zichtbare URL, HTTP-status, CSP, statusfragment, order-idempotentie en dat Google-admin bereikbaar blijft.
6. Rollback: verwijder uitsluitend de twee Worker-routes; de huidige GitHub Pages doorverwijzing werkt dan weer. Verwijder CASUS_BRIDGE_SECRET als de bridge niet meer gebruikt wordt. Laat bestaande orders/registratie ongewijzigd.

Beperkingen: deze branch bevat voorbereide code en stubtests, geen geactiveerde Cloudflare- of Apps Script-deployment. Native sessies zijn niet automatisch gemigreerd van het Google-origin; bestaande statuslinks zijn de overdrachtsroute. De Google backend kan alleen bij gecontroleerde deployment vanuit de eigenaar worden gewijzigd. De browser ontvangt geen sleutel of Google-API-endpoint voor klant-RPC.
