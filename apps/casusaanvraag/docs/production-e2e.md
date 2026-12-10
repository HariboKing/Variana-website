# Eén echte E2E-test — nog niet uitgevoerd

Deze test mag pas starten nadat Randy de gekozen productiehost, toegang, kosten, echte productieversie, rechtstreeks ingevoerde Developer API-key en fictieve testcasus heeft bevestigd. Een succesvolle Sessions API-response bewijst alleen een sessiestart; de workflow en Drive-uitvoer vragen afzonderlijke controle.

## Voorbereiden

- [ ] Noteer datum, uitvoerder en goedgekeurde origin.
- [ ] Noteer het door Randy bevestigde gehele `ANTHROPIC_AGENT_VERSION`-nummer. Versie 5 was de Felix-test met specifieke input en alleen stap 0, 2, 3, 4, 5 en 6; neem die niet stilzwijgend over.
- [ ] Laat Randy in Claude bevestigen dat de gekozen versie algemene nieuwe casusinput verwerkt en welke volledige stapuitvoer bij deze test verwacht wordt. Schrijf die concrete stappen en verwachte documenten hieronder op.
- [ ] Bevestig agent `agent_015htfm3CssfGBoqBjmYtA5J`, environment `env_01QH9WHg6xpZEaqVaWR1PRWU`, vault `vlt_011Chr7o3bG2EgHR9LsGv94M` en workspace Default. Vul alleen bij een multi-workspace-key het echte `wrkspc_…`-ID in.
- [ ] Randy heeft `ANTHROPIC_API_KEY` zelf in de runtime secret store ingevoerd. Noteer alleen dat dit is gebeurd, nooit de waarde.
- [ ] Bevestig Simone's account, het beheer-e-mailadres, de serverallowlist en de Access-policy. Een derde account en ontbrekend JWT worden geweigerd.
- [ ] Leg vast of `VARIANA_CASE_BUDGET_CENTS` leeg blijft of welk positief aantal centen Randy kiest. Een voorbeeld van 500 cent is geen standaardbudget.
- [ ] Noteer de bedoelde Variana-outputmap in Drive en de vereiste leesrechten voor de testontvanger. Resources was bij de eerdere Felix-sessie leeg; voeg geen resource of nieuwe Drive-connector toe op basis van een aanname.
- [ ] Maak één fictieve testcasus met een unieke titel en herkenbare omschrijving. Bewaar de verwachte tekst voor vergelijking zonder deze in Git, logs of deze checklist te plakken.

Verwachte productie-uitvoer, vóór starten in te vullen in een besloten testverslag:

| Workflowstap | Verwacht document of resultaat | Controlecriterium |
| --- | --- | --- |
| Door Randy bevestigde stappen | Door Randy bevestigde bestanden | Inhoudelijk criterium per stap |

## Uitvoeren

1. Publiceer eerst met `VARIANA_LIVE_SUBMISSIONS=false` en verifieer op de goedgekeurde host dat indienen uit staat. Controleer authenticatie en allowlist voor alle routes, ook `/api/me`, `/api/cases` en statische assets. De lokale simulator is geen bewijs van een werkende productieproxy.
2. Zet na bovenstaande bevestigingen `VARIANA_LIVE_SUBMISSIONS=true` en deploy de vastgepinde configuratie. Wijzig geen agent, Dynamic Workflows, specialistische prompts, vault of Drive-configuratie tijdens deze test.
3. Meld aan met een toegestaan account. Vul de fictieve titel en de volledige omschrijving in en klik één keer *Start casus*. Controleer dat de knop tijdens inzending is uitgeschakeld. Noteer alleen de eigen referentie in het besloten testverslag.
4. Controleer read-only in D1 dat dezelfde registratie `started` bevat en een `sesn_…`-ID heeft. Controleer dat er voor deze gebruiker en aanvraag-ID één reservering bestaat. Herladen mag geen nieuwe aanvraag starten.
5. Open de Claude Console in Default. Zoek de sessie met het opgeslagen `sesn_…`-ID of `metadata.portal_request_id` gelijk aan de aanvraagreferentie. Controleer de exacte titel, agentversie, environment, vault en eventueel budget. Controleer dat er maar één bijbehorende sessie bestaat.
6. Controleer het initiële `user.message`-event: de volledige oorspronkelijke omschrijving moet gelijk zijn aan de ingevoerde testtekst. Controleer de events, want de create-response bevat die input niet terug.
7. Sluit desgewenst het aanvraagtabblad nadat de start is bevestigd. Geef Claude zelfstandig tijd om de workflow af te ronden. Een startbevestiging is geen gereedmelding.
8. Open de afgesproken Variana-outputmap in Google Drive. Controleer een nieuwe casusmap voor precies deze test en het document met originele klantinput. Vergelijk de inhoud met de oorspronkelijke omschrijving.
9. Controleer elk vooraf afgesproken stapresultaat in Claude én de bijbehorende uitvoer in Drive. Noteer per stap geslaagd, ontbrekend of afwijkend. Alleen een map of één document is onvoldoende.
10. Controleer de leesrechten met de bedoelde ontvanger of de expliciete sharing-instellingen. Publiceer geen Drive-link via de aanvraagpagina; versie 1 heeft daar geen route voor.

## Bij een fout of onzekere uitkomst

Zet nieuwe live-inzendingen uit en behoud de bestaande aanvraagregistratie. Geef de referentie aan Randy en volg het read-only herstelproces in de README. Zoek de sessie aan de hand van de metadata en operationele request-ID; stuur niet opnieuw een startverzoek en verwijder geen reservering. Een door budget gepauzeerde sessie kan later door een beheerder via de Sessions API worden bijgesteld; maak daarvoor geen nieuwe casus aan.

## Vrijgeven aan Simone

Geef de vaste HTTPS-link pas door na een geslaagde echte test van de sessie én de volledige Drive-uitvoer. Leg de goedgekeurde host, Access-policy, beheerder, productieversie, secret-invoer, budgetkeuze en testuitkomst vast in een besloten operationeel verslag. De echte uitkomsten en eventuele klantdata blijven buiten de openbare repository.
