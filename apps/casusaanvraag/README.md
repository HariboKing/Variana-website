# Besloten Variana-casusaanvraag

Zelfstandige aanvraagpagina met een API op dezelfde origin. Alleen Simone en de ingestelde beheeridentiteit kunnen aanvragen indienen. De productieadapter is een Cloudflare Worker met Static Assets, D1 en Cloudflare Access. De lokale Node.js-server gebruikt SQLite, ondertekende fictieve testidentiteiten en een gesimuleerde Claude API. Hij kan geen echte Claude-sessies starten.

**Opleverstatus:** lokaal getest, geen productiepublicatie, DNS-wijziging of echte Claude-aanroep uitgevoerd. Live-inzendingen staan standaard uit. Agentversie 5 hoort volgens de opdracht bij de Felix-test; er is bewust geen productieversie ingevuld. De echte E2E-test staat in [docs/production-e2e.md](docs/production-e2e.md).

## Bestaande website

Geïnspecteerd: `HariboKing/Variana-website`, hoofdbranch op commit `e1af462`. In de repository staat geen `AGENTS.md`. De website gebruikt gewone HTML/CSS/JavaScript, `beheer/build.py` en GitHub Pages met `CNAME=variana.nl`. Er is geen bestaande serverruntime, hostingmanifest of Actions-workflow in de bron gevonden. Deze module hergebruikt de techniek en de navy-, staalblauwe en petrolkleuren, zonder bestaande bestanden, routes, navigatie, build of publicatie te wijzigen.

Alle nieuwe bron staat onder `apps/casusaanvraag/`. Voer de websitegenerator hiervoor niet uit. De module heeft haar eigen installatie, tests en deployment. Publicatie op GitHub Pages biedt geen werkende of beveiligde API; gebruik uitsluitend de afzonderlijke serverruntime als aanvraagomgeving. De bronrepository is openbaar en bevat daarom geen secrets of klantdata.

## Lokaal starten

Vereist: Node.js 24 of hoger en pnpm 11.25.0. Vanuit de repository:

```powershell
Set-Location apps/casusaanvraag
pnpm install --frozen-lockfile
Copy-Item .env.example .env
pnpm dev
```

Open **http://127.0.0.1:8787/** en kies *Testen als Simone* of *Testen als beheerder*. Dat zijn fictieve, door deze lokale server ondertekende identiteiten; dit is geen echte aanmelding bij Simone. De server bindt uitsluitend aan loopback, controleert de Host-header en importeert deze aanmeldroutes niet in de Worker. De tweede testidentiteit is de eerste allowlistwaarde naast Simone (standaard `beheerder@example.invalid`). Gebruik fictieve casusinput.

Op Windows kun je na installatie ook `./scripts/start-local.ps1` uitvoeren. Stop de server met Ctrl+C. Bij een herstart moet je opnieuw lokaal aanmelden. In `.local/cases.sqlite` blijven alleen operationele aanvraagregistraties bewaard; de titel en omschrijving worden niet opgeslagen. Lokale `.env`, databases en dependencies staan in `.gitignore`.

De lokale standaard `VARIANA_SIMULATION=true` geeft *Testaanvraag ontvangen* met een fictief `sesn_mock…`-ID. Er wordt niets naar Claude of Drive verstuurd. `VARIANA_MOCK_OUTCOME=rejected` simuleert weigering; `uncertain` simuleert verbindingsverlies na verzending. Herstart na een wijziging. Zet `VARIANA_SIMULATION=false` om de uitgeschakelde aanvraagstand te bekijken. De lokale server weigert `VARIANA_LIVE_SUBMISSIONS=true`.

Voor een opgeslagen lokale referentie:

```powershell
pnpm inspect VAR-<volledige-uuid>
```

Dit commando leest alleen de registratie. Het start of herhaalt geen sessie.

## Controleren

```powershell
pnpm test
pnpm check
pnpm dry-run
```

De 20 Node-tests gebruiken echte SQLite-reserveringen en cryptografisch ondertekende JWT's. Ze controleren autorisatie bij iedere route, gespoofte e-mailheaders, verkeerde issuer/audience/signature, verlopen tokens, exacte originele klantinput, versiepin, optioneel budget, gelijktijdige dubbelklikken, retries, inhoudsconflicten, weigering, onzekere uitkomst, databaseherstart en opslagfouten. Ook Origin, CSRF, invoergrenzen, gebruikslimieten en uitgeschakelde live-inzendingen worden getest. `dry-run` bundelt alleen; het publiceert niet.

Aanvullend zijn de lokale browserflow (aanmelden, indienen, referentie en herladen), een smal scherm en desktop gecontroleerd. De bestaande websitecontroles slagen ongewijzigd: 69 URL-, 49 route- en 23 voorbeeldcontroles. De Cloudflare-accountconfiguratie en echte Claude/Drive-workflow zijn hiermee niet end-to-end geverifieerd.

## Configuratie

| Naam | Gebruik |
| --- | --- |
| `VARIANA_ALLOWED_EMAILS` | Alleen `simone@twoc.nl` plus Randy's bevestigde beheer-e-mailadres, gescheiden door een komma. Iedere pagina en iedere API-aanroep controleert dit opnieuw. |
| `VARIANA_PUBLIC_ORIGIN` | Exact de goedgekeurde HTTPS-origin, zonder pad of afsluitende slash. Lokaal gebruikt de server `http://127.0.0.1:8787`. |
| `VARIANA_LIVE_SUBMISSIONS` | Standaard `false`. Pas na productiebevestiging en testvoorbereiding expliciet `true`. |
| `VARIANA_SIMULATION` | Alleen lokaal `true`. De Worker weigert deze simulatievlag. Niet in productie configureren. |
| `VARIANA_MOCK_OUTCOME` | Alleen lokaal: `success`, `rejected` of `uncertain`. |
| `VARIANA_CSRF_SECRET` | Productiesecret van minstens 32 willekeurige tekens. De lokale server genereert zelf een tijdelijk secret. |
| `CLOUDFLARE_ACCESS_TEAM_DOMAIN` | Vast `https://<team>.cloudflareaccess.com`, zonder slash erachter. |
| `CLOUDFLARE_ACCESS_AUD` | De application audience van precies deze Access-applicatie. |
| `ANTHROPIC_API_KEY` | Developer API-key voor de bestaande Claude-workspace. Randy voert die rechtstreeks in de runtime secret store in. |
| `ANTHROPIC_AGENT_ID` | `agent_015htfm3CssfGBoqBjmYtA5J`. |
| `ANTHROPIC_AGENT_VERSION` | Verplicht positief geheel productieversienummer; geen standaard en geen `latest`. Randy bevestigt eerst de juiste versie. |
| `ANTHROPIC_ENVIRONMENT_ID` | `env_01QH9WHg6xpZEaqVaWR1PRWU`. |
| `ANTHROPIC_VAULT_IDS` | `vlt_011Chr7o3bG2EgHR9LsGv94M`; bij meerdere IDs kommagescheiden. |
| `ANTHROPIC_WORKSPACE_ID` | Alleen bij een sleutel voor meerdere workspaces: het echte `wrkspc_…`-ID van Default. Nooit de tekst `Default`. |
| `VARIANA_CASE_BUDGET_CENTS` | Optioneel positief geheel aantal USD-centen, zonder voorloopnullen. Leeg betekent geen portaalbudget; er is geen standaardbedrag. |

Een ingesteld budget wordt uitsluitend bij sessieaanmaak toegevoegd als `budget: {type:"limit", max_list_cost:{amount:"<centen>", currency:"USD"}}`. Het omvat de regieagent en subagents samen. Dit is geen garantie van een exact factuurmaximum: al toegelaten modelrequests kunnen nog afronden. Budget verhogen van een bestaande sessie en API-tegoed aankopen blijven buiten deze pagina. Simone's Billing-rol geeft hier geen extra beheerfuncties.

## Hostingvoorstel — eerst akkoord van Randy

Voorgesteld: een afzonderlijke Cloudflare Worker met D1 en Access; HTML en `/api/*` op één origin. Voor toegang: een beheerde Google/OIDC-aanmelding in Cloudflare Access met een policy voor uitsluitend Simone en de bevestigde beheerder. De backend verifieert het Access-JWT met de officiële `jose`-methode (JWKS, vaste issuer, application audience, RS256 en verplichte claims) en autoriseert uitsluitend `payload.email`. Een losse e-mailheader wordt niet vertrouwd.

De Worker gebruikt Static Assets. Daarom wordt niet op `ctx.access` vertrouwd: Cloudflare documenteert een beperking voor deze combinatie. `run_worker_first=true` beschermt ook de assets. `workers_dev=false` en `preview_urls=false` vermijden alternatieve publieke ingangen. Houd deze instellingen zo totdat een gecontroleerde host en Access-applicatie bestaan.

Prijscontrole 10 december 2026: [Workers Free](https://developers.cloudflare.com/workers/platform/pricing/) heeft 100.000 requests/dag en 10 ms CPU per request. Workers Paid kost minimaal USD 5 per account per maand plus meergebruik. [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) bevat 5 miljoen gelezen rijen/dag, 100.000 geschreven rijen/dag en 5 GB; quota kunnen de dienstverlening blokkeren. [Access](https://www.cloudflare.com/plans/zero-trust-services/) biedt een gratis plan voor kleine teams. De lokale test kost geen hostinggeld. Voor productie is Paid een voorstel vanwege de ruimere CPU-limiet, geen al afgesloten abonnement. Claude-verbruik en eventuele domeinkosten komen daar afzonderlijk bij. Controleer bestaande accountplannen en actuele prijzen bij goedkeuring.

Laat Randy de hostnaam, Access-identiteitsprovider, beheeridentiteit en het gewenste plan bevestigen **voordat** provisioning, DNS-aanpassingen of productiepublicatie plaatsvinden. Een custom domain vereist een geschikte Cloudflare-zone. Als die niet beschikbaar is, kies eerst een passende onafhankelijke hostnaam; verhuis de DNS van `variana.nl` niet stilzwijgend. Geen van deze externe wijzigingen is bij deze oplevering uitgevoerd.

## Deployment na akkoord

1. Meld aan op het goedgekeurde Cloudflare-account: `pnpm exec wrangler login`. Maak D1 aan: `pnpm exec wrangler d1 create variana-casusaanvraag`. Zet de teruggegeven database-ID in `wrangler.jsonc`.
2. Richt voor de **volledige host** een Cloudflare Access self-hosted application in, met beheerde aanmelding en exact dezelfde twee e-mailadressen als de backendallowlist. Geen brede domeinpolicy, bypass-policy of service-tokenbeleid voor deze gebruikersroute. Noteer team domain en application AUD.
3. Vervang de voorbeeldorigin, allowlist, Access-instellingen en lege versie in `wrangler.jsonc`. Laat live op `false`. De agent-, environment- en vault-IDs staan al als niet-geheime voorbeeldconfiguratie in dit bestand. Wijzig de bestaande agent, workflows, specialistische prompts en Drive-configuratie niet.
4. Voeg uitsluitend voor de goedgekeurde host bijvoorbeeld `"routes": [{"pattern":"casus.variana.nl","custom_domain":true}]` toe. Dit is een voorbeeld, geen reeds ingericht subdomein. Behoud de bestaande `CNAME`, GitHub Pages en DNS-records voor de hoofdwebsite. Richt dit pas in als de zone en DNS-wijziging expliciet zijn goedgekeurd.
5. Randy zet de secrets interactief in de runtime secret store, zonder sleutelwaarden in bron, commandoregel, chat of screenshots:

```powershell
pnpm exec wrangler secret put ANTHROPIC_API_KEY
pnpm exec wrangler secret put VARIANA_CSRF_SECRET
```

6. Pas de migratie toe en controleer de bundel. Deploy alleen na akkoord:

```powershell
pnpm exec wrangler d1 migrations apply variana-casusaanvraag --remote
pnpm test
pnpm check
pnpm dry-run
pnpm deploy
```

7. Test de afgeschermde host eerst met live uit: anoniem aanmelden vereist, een derde account geweigerd, Simone en beheerder toegelaten, `/api/me` meldt `disabled`, `/api/cases` start niets. Controleer ook een directe ongeautoriseerde origin-aanroep en alternatieve hostnamen. Geen JWT of e-mailheader handmatig uit het browserprofiel kopiëren.
8. Voer daarna uitsluitend de voorbereide [echte E2E-test](docs/production-e2e.md) uit met bevestigde productieversie, sleutel en fictieve testcasus. Geef de vaste link pas aan Simone na verificatie in Claude én Drive. Zet bij een mislukte test live weer uit; herstel geen aanvraag door haar reservering te verwijderen.

De deployment is bewust handmatig. Er is geen workflow aan de hoofdwebsite toegevoegd en geen PR automatisch gemerged.

## Sessiestart, duplicaten en herstel

De browser bewaart vóór verzending een UUID, payloadhash en operationele status in `sessionStorage`, zonder titel of omschrijving. Een dubbele submit tijdens verzending wordt geblokkeerd. Herladen van een onzekere aanvraag maakt geen nieuwe ID. De server reserveert `(hash van geverifieerd e-mailadres, aanvraag-ID)` atomair in D1 vóór één externe POST. Dezelfde ID met dezelfde input geeft dezelfde registratie terug; andere input geeft een conflict. Er zijn maximaal drie nieuwe reserveringen per gebruiker per tien minuten. Een bestaande aanvraag blijft ook boven die limiet opvraagbaar via dezelfde POST.

Claude krijgt precies één `POST https://api.anthropic.com/v1/sessions` met Bearer-key, API-versie `2026-10-21`, beta `managed-agents-2026-04-01` en `initial_events`. Titel en omschrijving worden niet getrimd of herschreven. Alleen na opslag van een geldig `sesn_…`-ID verschijnt *Casus gestart*. De Worker registreert door via `waitUntil`, ook wanneer de browser sluit. De workflow draait vervolgens bij Claude zelfstandig verder.

De backend herhaalt een externe start nooit automatisch. Netwerkverlies, timeout (20 seconden), onleesbaar resultaat, ongeldige sessie-ID of onzekere serverfout geeft `uncertain`. Een achtergebleven `pending`-reservering wordt na 30 seconden naar de bezoeker als onzeker getoond, zonder een nieuwe start. Een duidelijke API-weigering blijft `rejected`. Ook als opslaan na een geslaagde Claude-aanroep faalt, wordt geen succes gemeld en blijft de reservering staan.

Bij controle krijgt Randy de `VAR-…`-referentie of, bij volledig verbindingsverlies, de door de browser bewaarde aanvraag-ID. Zoek read-only in D1, bijvoorbeeld via de Cloudflare-console of:

```powershell
pnpm exec wrangler d1 execute variana-casusaanvraag --remote --command "SELECT reference, request_id, status, session_id, anthropic_request_id, created_at, updated_at, mode FROM case_requests WHERE reference = 'VAR-<uuid>';"
```

Zoek bij een ontbrekende serverreferentie op `request_id`. Controleer vervolgens in de Claude Console `metadata.portal_request_id`, de sessie-ID en operationele logs. Verwijder of reset een reservering niet om opnieuw te proberen. Een nieuwe, expliciete inzending kan pas nadat is vastgesteld dat de eerdere aanvraag geen sessie heeft gestart; bij een bestaande sessie gebruik je die sessie voor verdere controle. Wijzigingen voor budgetverhoging en statusbeheer vallen buiten versie 1.

Logs bevatten alleen referentie, tijdstip, uitkomst en zo nodig het Anthropic-request-ID. De database bewaart een identiteitshash, aanvraag-ID, inhoudshash, status en sessiekoppeling; geen klantinhoud. Ruwe API-fouten en secrets worden niet gelogd of aan de bezoeker getoond. Workers Observability staat standaard uit; activeer eventueel alleen de vereiste operationele logging binnen het goedgekeurde accountbeleid. Er zijn geen betaalgegevens, agentinstellingen, casusstatusroutes of Drive-links in de pagina.

## Later verwijzen vanaf variana.nl

Als bijvoorbeeld `https://casus.variana.nl/` later afzonderlijk is ingericht en getest, voeg dan op een gekozen websitepagina één gewone link naar die origin toe. Dat hoeft geen onderdeel van de bestaande navigatie te worden. De aanvraagmodule blijft aanmelding afdwingen als iemand die link doorstuurt. De hoofdwebsite hoeft haar host, routes en publicatiewerkwijze niet te veranderen.

Een toekomstige Drive-link mag pas zichtbaar worden na bevestiging door de agent voor de betreffende casus én controle dat de ontvanger leesrechten heeft. De huidige module heeft zelf geen Drive-connector nodig: de bestaande vault levert die authenticatie bij sessiestart.

Bronnen voor de koppeling: [Sessions create](https://platform.claude.com/docs/en/api/beta/sessions/create), [sessies en initial events](https://platform.claude.com/docs/en/managed-agents/sessions), [Developer API keys](https://platform.claude.com/docs/en/manage-claude/api-keys), [sessiebudgetten](https://platform.claude.com/docs/en/managed-agents/budgets), [Access-JWT-validatie](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/), [Worker Access-beperkingen](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).
