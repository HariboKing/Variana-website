# Online Sites-publicatie

Op 10 december 2026 is de zelfstandige aanvraagpagina gepubliceerd via de door Randy goedgekeurde bestaande Sites-hosting:

https://variana-casus-starten.werkruimte-v-6293.chatgpt.site

De publicatie staat los van GitHub Pages; variana.nl, CNAME, DNS en de bestaande website zijn ongewijzigd. De eerdere Cloudflare Paid-hosting was een voorstel en is niet ingericht of afgesloten.

De Sites-audience is custom: alleen eigenaar randy@twoc.nl en externe viewer simone@twoc.nl. Sites verzorgt beheerde ChatGPT-aanmelding. De Sites-adapter gebruikt de door Sites dispatch geverifieerde oai-authenticated-user-id en oai-authenticated-user-email en controleert daarnaast de serverallowlist op iedere pagina en API-aanroep. Deze adapter hoort uitsluitend achter Sites dispatch; gebruik hiervoor niet de losse Cloudflare Access-adapter zonder aanpassing.

De volledige gepubliceerde bron is vastgelegd in de aan Sites gekoppelde bronrepository onder commit 7d5d99cc1b5f368b0d96eec3f7bd70a45a3a53f0, Sites-versie 1. De kernroute en atomische reservering zijn overgenomen uit deze module. De nieuwe Sites-adapter bundelt HTML/CSS/JavaScript in een Worker. D1 is gebonden als DB; schema-migraties staan onder drizzle/. Het willekeurige CSRF-secret staat uitsluitend in de runtime secret store. De exacte publicatie-origin is als runtimeconfig ingesteld.

VARIANA_LIVE_SUBMISSIONS=false blijft actief. Het formulier en de aanmelding zijn online beschikbaar, maar Start casus is uitgeschakeld. De lokale simulator is niet op de online host aangesloten. Voor echte aanvragen moet Randy de productieversie bevestigen, ANTHROPIC_AGENT_VERSION instellen en ANTHROPIC_API_KEY rechtstreeks in de runtime secret store invoeren. Daarna volgt de vooraf afgesproken echte E2E-test in Claude Console en Google Drive, inclusief originele klantinput, juiste casusmap en volledige afgesproken stapuitvoer. Er is nog geen echte Claude-sessie gestart.

Validatie: twintig kerncontroles geslaagd; de gebouwde Sites-bundel is aanvullend gecontroleerd op aanmelding, allowlist, assets, CSP en uitgeschakelde starts. Sites bevestigde succesvolle publicatie. Anonieme browsertoegang toont de beveiligde ChatGPT-aanmelding. De formuliercontrole met een werkelijk aangemeld toegestaan account vereist nog de aanmelding van Randy of Simone.
