# Direct afnemen — 14 december 2026

Route: Direct afnemen → doelgroep → uitwerking → toelichting → contact- en factuurgegevens → akkoord en aanvraag. De bestaande eenmalige verkoperscodes blijven beschikbaar. De Variana-huisstijl blijft behouden.

## Vast bevestigde tarieven

Alle bedragen exclusief 21% btw, per losse opdracht. Tijdens bestellen wordt de prijs pas bij **Akkoord en opdracht** getoond, uitsluitend in de verplichte verklaring bij de algemene voorwaarden en betaling. Productkeuze, gegevenspagina, de voorafgaande samenvatting en de definitieve bestelknop bevatten geen bedrag. De bestelstatus en nieuwe klantbevestigingen tonen na bestelling het bedrag exclusief btw. De server bewaart de btw en het bedrag inclusief btw voor de latere factuurtaak. Betaling achteraf per factuur, termijn veertien kalenderdagen. Geen online betaling of incasso.

| Doelgroep | Marktanalyses | Bedrijfsplan / blauwdruk | Specialistische module |
| --- | ---: | ---: | ---: |
| Start-up / scale-up / individu | €500 | €1.500 | €1.500 |
| MKB | €2.500 | €3.500 | €3.500 |
| Enterprise | €5.000 | €12.500 | €7.500 |

Het analysepakket omvat alle vijf analyses: SWOT, concurrentie, stakeholders, omgeving en algehele markt. Een specialistische opdracht vraagt daarnaast om adviesrapport, scenariovergelijker of de naam van één andere specialistische module. De prijs en scope worden servermatig vastgelegd. De website-tarieven worden met deze bevestigde bedragen gelijkgetrokken.

## Gegevens en verklaringen

De klant krijgt geen zakelijke/particuliere keuzelijst. De juridische hoedanigheid wordt niet uit doelgroep of bedrijfsnaam afgeleid. Twee niet vooraf aangevinkte verklaringen worden met hun exacte tekst, tijdstip, voorwaardenversie en oorspronkelijke invoer opgeslagen:

1. Algemene voorwaarden en privacy, met: “Ik ben mij ervan bewust dat ik een dienst ter waarde van € [bedrag] exclusief btw afneem en ga akkoord met het betalen hiervan.” Dezelfde verklaring vermeldt de directe kosten en facturatie achteraf. Bij bekende wachtrij vermeldt deze verklaring ook het wachten op verwerking.
2. De door Randy gevraagde verklaring: “Ik wil dat Variana direct na indiening start met de uitvoering en doe daarom vrijwillig afstand van mijn wettelijk recht op herroeping.”

De link Algemene voorwaarden opent de huidige daadwerkelijk beschikbare bestelvoorwaarden. Randy levert later aanvullende algemene voorwaarden; er worden geen niet beschikbare teksten als aanvaard geregistreerd. De verklaring wordt als afstandverzoek vastgelegd, zonder een niet gegeven apart akkoord met volledige uitvoering te fabriceren. Bestaande herroepingsregistratie en menselijke beoordeling blijven bestaan.

De klant licht eerst het idee of vraagstuk toe op een aparte pagina. Voor een blauwdruk vraagt de tekst uitsluitend om het product of de dienst; voor de vijf analyses om brede informatie over product/dienst, organisatie, doelgroepen, behoeften, problemen, oplossingen en team; voor een specialistische module om een concrete vraag en zo veel mogelijk toelichting. Pas daarna volgen de contact- en factuurvelden. Teruggaan en wijzigen bewaart beide delen van de invoer. De oorspronkelijke titel en toelichting worden bij de serveraanvraag met de later ingevoerde gegevens samengevoegd.

Het blok over factuurland en het btw-vinkje staan niet meer in het formulier. De bestaande serverberekening blijft 21% btw toepassen; nieuwe registraties leggen vast dat hiervoor geen afzonderlijke klantverklaring is gevraagd. De interne mail noemt dit een systeeminstelling. Historische klantverklaringen en mailinhoud blijven behouden.

De definitieve knop toont groot en in hoofdletters **VRAAG [GEKOZEN PRODUCT] AAN**, met klein daaronder **(met betaalverplichting)**. Bij een specialistische bestelling gebruikt de knop de gekozen module, zoals Scenariovergelijker. De tekst onder de knop luidt: **De uitvoering start direct. Er wordt niet direct online betaald.** De technische bescherming tegen dubbele starts en de bestaande tegoedwachtrij blijven bestaan. Besloten beheertests houden de expliciete kosteloze proefknop.

## Uitvoering en bevestigingen

Nieuwe orders vermelden twee werkdagen na de daadwerkelijke start: 48 uur gerekend op werkdagen, exclusief weekenden en Nederlandse feestdagen. De samenvatting, bestelstatus, duurzame bestelbevestiging en startmail gebruiken dezelfde opgeslagen prijs, doelgroep, product, scope en termijn. Reeds aanvaarde orders worden niet achteraf gewijzigd; hun oorspronkelijke mailinhoud blijft onveranderd voor verzend-idempotentie.

Nieuwe Claude-starts genereren altijd het volledige bedrijfsplan / de blauwdruk. De gekozen klantuitwerking en scope worden als aandachtspunten meegestuurd, met de expliciete opdracht geen afzonderlijke specialistische module te genereren. Variana werkt specialistische opdrachten handmatig af vanuit de blauwdruk. Deze interne werkwijze staat niet in de klantbevestiging. De oorspronkelijke klantvraag blijft exact bewaard en wordt ongewijzigd in een eigen tekstblok verzonden. De bestaande agentversie, credential vault, omgeving en bescherming tegen dubbele starts blijven behouden. De tegoedwachtrij blijft bestaan. Dit geldt ook voor een nog niet gestarte aanvraag met een oudere onderzoekscontext; een onzekere start wordt niet opnieuw gestart.

Iedere nieuwe definitieve bestelling krijgt daarnaast één interne bestelmail aan **info@variana.nl**. Bij een specialistische opdracht luidt het onderwerp exact **Specialistische module besteld**; de andere onderwerpen zijn **Marktanalyses besteld** en **Bedrijfsplan / blauwdruk besteld**. De interne mail bevat doelgroep, product, modulekeuze, scope, prijs exclusief btw, alle contact- en factuurvelden, volledige oorspronkelijke casus en exacte klantakkoorden. Alleen het bestaande beheer kan deze interne mail vooraf/in de registratie bekijken.

De interne mail is een eigen duurzaam outbox-event met dezelfde lease, Resend-idempotentiesleutel en payloadcontrole als de bestaande klantmails. Een tijdelijke verzendfout wordt via de gedeelde vijfminutentaak hervat zonder de klantbevestiging of Claude-start te herhalen. Permanente fouten en pogingen buiten het veilige herhaalvenster worden zichtbaar als `manual_review` in het beheer. Een mailstoring blokkeert de aanvaarde onderzoeksopdracht niet. De afgeschermde proefbestelling gebruikt voor alle drie de mailtypen uitsluitend een stub. Reeds aanvaarde bestellingen krijgen niet achteraf een nieuwe mail of aangepaste bevestiging.

`Checkout.gs` bevat de catalogus, prijsberekening, verklaringsteksten en nieuwe bevestiging. `CheckoutUI.js` bevat de vier stappen. De build combineert die met de bestaande modules. Een nieuwe beleidsgoedkeuring is nodig voordat de nieuwe afneemroute live kan worden gebruikt; de bestaande beheerder doet dit via hetzelfde beveiligde beheerformulier.

## Aanpassing navigatie en klantteksten

Vaste afspraak: niets uitschakelen zonder expliciete opdracht van Randy (zie USER-PREFERENCES.md). De openbare route volgt de expliciete activeringsinstelling; achtergrondgezondheid en een gewijzigde teksthash schakelen deze niet uit. Verwerking blijft tegen dubbele starts beschermd.

Eerdere stappen zijn bovenaan aanklikbaar en bewaren ook nog niet verstuurde invoer. Aanvraagcomplexiteit vervangt doelgroep als aanduiding voor de complexiteitskeuze. De derde productkeuze heet Dien een specifieke vraag in, zonder extra modulekeuzelijst. De compacte gegevenspagina heet Naar wie kunnen we het opsturen?; optionele organisatiegegevens zijn ingeklapt. Betalingsinformatie staat tijdens de aanvraag alleen in de akkoordverklaring; wachtrijmeldingen staan niet meer in de klantflow.
