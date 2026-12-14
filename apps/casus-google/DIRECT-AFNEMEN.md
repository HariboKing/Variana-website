# Direct afnemen — 14 december 2026

Route: Direct afnemen → doelgroep → uitwerking → gegevens → akkoord en bestelling. De bestaande eenmalige verkoperscodes blijven beschikbaar. De Variana-huisstijl blijft behouden.

## Vast bevestigde tarieven

Alle bedragen exclusief 21% btw, per losse opdracht. Betaling achteraf per factuur, termijn veertien kalenderdagen. Geen online betaling of incasso.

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

Nieuwe Claude-starts ontvangen de gekozen uitwerking en scope als aparte tekstcontext. De oorspronkelijke klantvraag blijft exact bewaard en wordt ongewijzigd in een eigen tekstblok verzonden. De bestaande agentversie, credential vault, omgeving en bescherming tegen dubbele starts blijven behouden. De tegoedwachtrij blijft bestaan.

`Checkout.gs` bevat de catalogus, prijsberekening, verklaringsteksten en nieuwe bevestiging. `CheckoutUI.js` bevat de vier stappen. De build combineert die met de bestaande modules. Een nieuwe beleidsgoedkeuring is nodig voordat de nieuwe afneemroute live kan worden gebruikt; de bestaande beheerder doet dit via hetzelfde beveiligde beheerformulier.
