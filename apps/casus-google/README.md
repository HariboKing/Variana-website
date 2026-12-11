# Variana – afzonderlijke casusomgeving naast GitHub Pages

De bestaande website en haar GitHub Pages-publicatie blijven staan. Deze zelfstandige Apps Script-webapp krijgt eigen toegangscodes en gebruikt een nieuw, privé Google-spreadsheet als register. Er is geen ChatGPT-account nodig voor klanten of verkopers. De Google-eigenaar is het reeds aan Drive gekoppelde account; alleen de eerste inrichting is aan die Google-identiteit gebonden.

De openbare hostingcontrole is op hetzelfde Google-project gepubliceerd en geeft het verwachte JSON-antwoord terug. De volledige toepassing is geplaatst en Google-toestemming is bevestigd. Beheerwachtwoord, API-inrichting en de eigen casustest moeten nog worden afgerond. Een afzonderlijke controle haalt de openbare probe zonder inlogheaders of cookies op en controleert een verse nonce. Bied de controlepagina niet als werkende casusomgeving aan.

## Gedrag

- Randy (`randy@variana.nl`) is beheerder; Simone (`simone@variana.nl`) wordt als eerste verkoper aangemaakt.
- Verkopers gebruiken hun mailadres als gebruikersnaam en een eigen portaalwachtwoord. Randy geeft nieuwe verkopers een eenmalige activatiecode. Deze is zeven dagen geldig; de verkoper kiest zelf een wachtwoord.
- Verkopers maken uitsluitend eigen klantcodes en kopiëren een volledig bericht of openen het in hun mailprogramma. Zij versturen dit vanuit hun bestaande webmail. Automatische mailverzending is in deze variant niet toegevoegd; daardoor is geen extra maildienst of Gmail-activering nodig.
- Klanten ontgrendelen met een code het vraagformulier. Naam, contactmail, organisatie, titel en oorspronkelijke vraag worden bewaard. De oorspronkelijke titel en vraag gaan ongewijzigd naar de bestaande Claude-agent, versie 8.
- Een code krijgt één vaste verkoper en maximaal één casusreservering. Alleen de toestand `started`, met geldig Claude-sessienummer, telt in het verkoopoverzicht. Het overzicht wordt uit de definitieve casusregistraties afgeleid; er is geen los tellertje dat uit synchronisatie kan raken.
- Resultaten blijven via de bestaande Claude-agent in de bestaande Drive-omgeving terechtkomen. Geen automatische resultaatmail, betalingen of commissie-uitbetaling.

## Duurzame eenmaligheid

Alle mutaties gebruiken hetzelfde Apps Script ScriptLock. De code en de bijbehorende casus vormen één opgeslagen aggregaat. De oorspronkelijke invoer wordt met de reservering bewaard, geflusht en teruggelezen vóór de enige POST naar Claude. De netwerkoproep gebeurt buiten de lock; andere aanvragen zien ondertussen de bestaande reservering en kunnen geen tweede POST uitvoeren.

Na timeouts, redirects, misvormde antwoorden of fouten blijft de reservering staan. De toepassing probeert niet automatisch opnieuw te starten. Een expliciete weigering blijft eveneens geregistreerd; Randy kan zo nodig een vervangende code maken. Er is geen knop die een onzekere casus opnieuw verstuurt. Beheer kan uitsluitend via een GET een reeds bestaande Claude-sessie controleren en koppelen wanneer `metadata.portal_request_id` overeenkomt. Een Claude-sessie kan niet voor twee codes meetellen.

De casusstatus en verbruikte code staan in dezelfde registratie. Verkoopcijfers volgen die registratie. Lange vragen worden als JSON-strings over acht cellen verdeeld, zodat ook Unicode, regeleinden en mogelijke spreadsheetformules letterlijk behouden blijven. Het register wordt niet openbaar gedeeld. Bewaar een back-up van register én Script Properties veilig samen; wijzig de app-secret niet terwijl codes actief zijn.

## Toegang en geheimen

Wachtwoorden worden in de browser met PBKDF2-HMAC-SHA256 (600.000 iteraties) afgeleid. Alleen een HMAC met een servergeheim wordt opgeslagen. Aanmeldpogingen zijn per account beperkt tot vijf per kwartier; sessies duren acht uur en worden bij intrekken of resetten onmiddellijk ongeldig. Activatie- en sessiecodes hebben 256 willekeurige bits. Klantcodes bevatten 120 onvoorspelbare bits en zijn alleen voor de juiste verkoper zichtbaar. De eerste browserclaim duurt maximaal 24 uur.

API-sleutel, app-secret en register-ID staan in Script Properties, niet in broncode of browser. Het gebruikersregister bevat geen platte wachtwoorden. Klantvragen en providerfouten worden niet gelogd. Serverfuncties zijn privé, behalve `doGet` en de autoriserende `rpc`-ingang. Elke beheerfunctie controleert de rol opnieuw.

Apps Script kent quota. Deze inrichting is bedoeld voor de eerste beperkte verkoopstroom; het register stopt bij 5.000 rijen en vraagt dan onderhoud. Google is de uitvoerder en opslagpartij voor het portaal; de bestaande Claude/Drive-keten blijft de onderzoeksomgeving. Eigenaarstoestemming voor Google Sheets, externe HTTPS-aanroepen en e-mailidentiteit is vereist. Er wordt geen Gmail- of mailverzendtoegang gevraagd.

## Plaatsen en controleren

1. Combineer `Core.gs` en `Code.gs` in `Portal.gs`; plaats deze als het scriptbestand en `Page.html` als HTML-bestand `Page`.
2. Gebruik de expliciete `appsscript.json`-scopes. Publiceer als webapp, uitvoeren als eigenaar, toegang Iedereen. Werk de bestaande implementatie bij om dezelfde URL te behouden.
3. Laat Randy de Google-toestemmingen zelf bekijken en bevestigen. Vervolgens kiest hij in het HTTPS-portaal zelf zijn beheerderswachtwoord. Er wordt een nieuw privé register aangemaakt; bestaande Drive-bestanden blijven staan.
4. Randy voert de Claude API-sleutel uitsluitend in het beveiligde beheerformulier in. Opslaan doet een GET op de agentversie. Casusstarts staan aanvankelijk uit.
5. Test bereikbaarheid zonder Google-login. Laat Randy zelf een klantcode maken en zijn eigen testcasus indienen. Controleer precies één juiste verkoopregistratie, de agentversie en daarna de Drive-uitvoer. De geautomatiseerde tests starten geen externe sessies of berichten.
6. Voeg pas na die controles een ingang vanaf de bestaande GitHub-website toe. Wijzig geen hoofddomein-, www-, mail- of hostinginstellingen om dit te bereiken.

## Tests

`test.mjs` bevat 20 scenario's voor rechten, activatie, sessie-intrekking, browserbinding, uitgifteherhaling, exacte invoer, dubbele verzending, crashes, onzekere uitkomsten, definitieve weigering, herstel, sessieuniekheid en echte adapteropslag. Ook de server- en browserscript-syntaxis wordt gecontroleerd. De tests gebruiken lokale geheugenadapters en geen externe diensten.
