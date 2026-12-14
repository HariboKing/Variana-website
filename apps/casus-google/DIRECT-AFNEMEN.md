# Direct afnemen — 14 december 2026

Route: Direct afnemen → doelgroep → uitwerking → gegevens → akkoord en bestelling. De bestaande eenmalige verkoperscodes blijven beschikbaar. De Variana-huisstijl blijft behouden.

## Vast bevestigde tarieven

Alle bedragen exclusief 21% btw, per losse opdracht. Productkeuze, gegevenspagina, samenvatting, definitieve bestelknop, akkoordtekst, bestelstatus en nieuwe klantbevestigingen tonen uitsluitend het bedrag exclusief btw. De server bewaart de btw en het bedrag inclusief btw voor de latere factuurtaak. Betaling achteraf per factuur, termijn veertien kalenderdagen. Geen online betaling of incasso.

| Doelgroep | Marktanalyses | Bedrijfsplan / blauwdruk | Specialistische module |
| --- | ---: | ---: | ---: |
| Start-up / scale-up / individu | €500 | €1.500 | €1.500 |
| MKB | €2.500 | €3.500 | €3.500 |
| Enterprise | €5.000 | €12.500 | €7.500 |

Het analysepakket omvat alle vijf analyses: SWOT, concurrentie, stakeholders, omgeving en algehele markt. Een specialistische opdracht vraagt daarnaast om adviesrapport, scenariovergelijker of de naam van één andere specialistische module. De prijs en scope worden servermatig vastgelegd. De website-tarieven worden met deze bevestigde bedragen gelijkgetrokken.

## Gegevens en verklaringen

De klant krijgt geen zakelijke/particuliere keuzelijst. De juridische hoedanigheid wordt niet uit doelgroep of bedrijfsnaam afgeleid. Twee niet vooraf aangevinkte verklaringen worden met hun exacte tekst, tijdstip, voorwaardenversie en oorspronkelijke invoer opgeslagen:

1. Algemene voorwaarden en privacy, directe kosten en betalingsverplichting voor de getoonde prijs achteraf per factuur. Bij bekende wachtrij vermeldt deze verklaring ook het wachten op verwerking.
2. De door Randy gevraagde verklaring: “Ik wil dat Variana direct na indiening start met de uitvoering en doe daarom vrijwillig afstand van mijn wettelijk recht op herroeping.”

De link Algemene voorwaarden opent de huidige daadwerkelijk beschikbare bestelvoorwaarden. Randy levert later aanvullende algemene voorwaarden; er worden geen niet beschikbare teksten als aanvaard geregistreerd. De verklaring wordt als afstandverzoek vastgelegd, zonder een niet gegeven apart akkoord met volledige uitvoering te fabriceren. Bestaande herroepingsregistratie en menselijke beoordeling blijven bestaan.

## Uitvoering en bevestigingen

Nieuwe orders vermelden twee werkdagen na de daadwerkelijke start: 48 uur gerekend op werkdagen, exclusief weekenden en Nederlandse feestdagen. De samenvatting, bestelstatus, duurzame bestelbevestiging en startmail gebruiken dezelfde opgeslagen prijs, doelgroep, product, scope en termijn. Reeds aanvaarde orders worden niet achteraf gewijzigd; hun oorspronkelijke mailinhoud blijft onveranderd voor verzend-idempotentie.

Nieuwe Claude-starts genereren altijd het volledige bedrijfsplan / de blauwdruk. De gekozen klantuitwerking en scope worden als aandachtspunten meegestuurd, met de expliciete opdracht geen afzonderlijke specialistische module te genereren. Variana werkt specialistische opdrachten handmatig af vanuit de blauwdruk. Deze interne werkwijze staat niet in de klantbevestiging. De oorspronkelijke klantvraag blijft exact bewaard en wordt ongewijzigd in een eigen tekstblok verzonden. De bestaande agentversie, credential vault, omgeving en bescherming tegen dubbele starts blijven behouden. De tegoedwachtrij blijft bestaan. Dit geldt ook voor een nog niet gestarte aanvraag met een oudere onderzoekscontext; een onzekere start wordt niet opnieuw gestart.

Iedere nieuwe definitieve bestelling krijgt daarnaast één interne bestelmail aan **info@variana.nl**. Bij een specialistische opdracht luidt het onderwerp exact **Specialistische module besteld**; de andere onderwerpen zijn **Marktanalyses besteld** en **Bedrijfsplan / blauwdruk besteld**. De interne mail bevat doelgroep, product, modulekeuze, scope, prijs exclusief btw, alle contact- en factuurvelden, volledige oorspronkelijke casus en exacte klantakkoorden. Alleen het bestaande beheer kan deze interne mail vooraf/in de registratie bekijken.

De interne mail is een eigen duurzaam outbox-event met dezelfde lease, Resend-idempotentiesleutel en payloadcontrole als de bestaande klantmails. Een tijdelijke verzendfout wordt via de gedeelde vijfminutentaak hervat zonder de klantbevestiging of Claude-start te herhalen. Permanente fouten en pogingen buiten het veilige herhaalvenster worden zichtbaar als `manual_review` in het beheer. Een mailstoring blokkeert de aanvaarde onderzoeksopdracht niet. De afgeschermde proefbestelling gebruikt voor alle drie de mailtypen uitsluitend een stub. Reeds aanvaarde bestellingen krijgen niet achteraf een nieuwe mail of aangepaste bevestiging.

`Checkout.gs` bevat de catalogus, prijsberekening, verklaringsteksten en nieuwe bevestiging. `CheckoutUI.js` bevat de vier stappen. De build combineert die met de bestaande modules. Een nieuwe beleidsgoedkeuring is nodig voordat de nieuwe afneemroute live kan worden gebruikt; de bestaande beheerder doet dit via hetzelfde beveiligde beheerformulier.
