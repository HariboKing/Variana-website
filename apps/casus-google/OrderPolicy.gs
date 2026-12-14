const ORDER_POLICY_VERSION_ = 'variana-bestelling-2026-12-12-v1';

function defaultOrderConfig_() {
  return {
    enabled: false,
    checkoutVersion: 2,
    mode: 'test',
    approvedPolicyHash: '',
    deliveryHours: 48,
    deliveryWorkingDays: 2,
    paymentTermDays: 14,
    dailyLimit: 3,
    merchant: {
      name: 'TWOC B.V. (The Wind Of Change)',
      address: 'Domburglaan 28, 2554 AR Den Haag',
      kvk: '77671765',
      vat: 'NL858804335B01',
      email: 'randy@variana.nl',
      confirmed: true
    },
    mailFrom: 'Variana <randy@variana.nl>',
    packages: [
      {id:'startup_scaleup', name:'Start-ups en Scale-ups', netCents:150000},
      {id:'mkb', name:'(Groot)-MKB', netCents:350000},
      {id:'enterprise', name:'Enterprise', netCents:1250000}
    ]
  };
}

function euroText_(cents) {
  return '€ ' + (cents / 100).toLocaleString('nl-NL', {minimumFractionDigits:2, maximumFractionDigits:2});
}

function orderPolicy_(config) {
  if(config.checkoutVersion===2)return checkoutPolicy_(config);
  const m = config.merchant;
  const terms = [
    'BESTELVOORWAARDEN VARIANA — ' + ORDER_POLICY_VERSION_,
    'Dienstverlener: ' + m.name + ', ' + m.address + '. KvK ' + m.kvk + '. Btw-id ' + (m.vat || '[nog bevestigen]') + '. Contact: ' + m.email + '.',
    'Product: één bedrijfsplan en organisatieblauwdruk op basis van het ingediende vraagstuk. De doelgroep bepaalt de complexiteit, omvang van de uitwerking en prijs. Er worden geen interviews, revisierondes, paginatallen of financieringsgaranties toegezegd.',
    'De bij de bestelsamenvatting getoonde eenmalige prijs, doelgroep en btw-specificatie gelden voor deze bestelling. Online bestellen is in deze eerste inrichting uitsluitend beschikbaar voor een Nederlands factuuradres onder de reguliere Nederlandse btw-behandeling.',
    'Door de definitieve knop Bestel met betalingsverplichting te gebruiken, geeft de klant opdracht en verplicht de klant zich de getoonde prijs te betalen. Er vindt geen online betaling of automatische incasso plaats. De factuur volgt achteraf en heeft een betalingstermijn van ' + config.paymentTermDays + ' kalenderdagen na factuurdatum.',
    'Zakelijke opdrachtgevers geven een definitieve opdracht tot directe uitvoering. Annulering na aanvaarding is niet mogelijk, behoudens dwingend recht en andere wettelijke mogelijkheden om de overeenkomst te beëindigen. De klant verklaart bevoegd te zijn namens de opgegeven organisatie te bestellen. Een particuliere opdrachtgever wordt niet door de keuze van een doelgroep als zakelijke opdrachtgever aangemerkt.',
    'Uitvoering begint na de overeengekomen startkeuze. Oplevering vindt plaats binnen ' + config.deliveryHours + ' uur na de start. Bij uitgestelde uitvoering geldt deze termijn vanaf de op de bevestiging vermelde startdatum. Het resultaat wordt intern op inhoud en kwaliteit gecontroleerd en volgens de bestaande afspraken gedeeld.',
    'De klant levert een juiste onderzoeksvraag, juiste contact- en factuurgegevens en de benodigde informatie. De oorspronkelijke vraag wordt bewaard. Bevindingen en plannen ondersteunen besluitvorming; de klant blijft verantwoordelijk voor besluiten en voor toetsing van relevante aannames.',
    'Voor consumenten geldt in beginsel veertien dagen bedenktijd na het sluiten van de overeenkomst. De klant kan zonder reden herroepen via Koop ongedaan maken in de casusomgeving, het modelformulier of een bericht aan ' + m.email + '. Een account is daarvoor niet nodig.',
    'Een consument kan afzonderlijk verzoeken om uitvoering tijdens de bedenktijd. Bij herroeping tijdens de uitvoering kan uitsluitend een evenredige vergoeding voor daadwerkelijk verrichte dienstverlening verschuldigd zijn, voor zover aan de wettelijke voorwaarden is voldaan. Deze vergoeding wordt bepaald naar het werkelijk uitgevoerde deel van de afgesproken dienst in verhouding tot de overeengekomen totaalprijs. De start van een Claude-sessie maakt niet automatisch het hele bedrag verschuldigd als annuleringskosten.',
    'Het herroepingsrecht kan na volledige uitvoering van de dienst vervallen wanneer de consument vooraf uitdrukkelijk met de uitvoering tijdens de bedenktijd heeft ingestemd en heeft erkend dat het recht na volledige uitvoering vervalt. Zonder die verklaringen wordt niet tijdens de bedenktijd gestart.',
    'Een herroepingsverzoek wordt met datum, tijd en orderreferentie bevestigd. Nog niet begonnen werk wordt geblokkeerd. Verzoeken tijdens uitvoering, eventuele kosten en correctie van de factuur worden door Variana beoordeeld; het systeem neemt daarover geen automatische financiële beslissing.',
    'Bij een onzekere technische start blijft de bestelling bewaard en onderzoekt Variana de bestaande aanvraag. De klant hoeft niet opnieuw te bestellen. Bij niet of niet tijdig kunnen leveren neemt Variana contact op over een passende oplossing. Wettelijke rechten van consumenten blijven gelden.',
    'Op de overeenkomst is Nederlands recht van toepassing, zonder afbreuk te doen aan dwingende rechten. Vragen of klachten kunnen naar ' + m.email + '.'
  ].join('\n\n');
  const privacy = [
    'PRIVACY-INFORMATIE VARIANA — ' + ORDER_POLICY_VERSION_,
    m.name + ' verwerkt naam, contactmail, factuuradres, klanttype, eventuele bedrijfsgegevens, doelgroep, vraagstuk en bestelakkoorden voor de bestelling, uitvoering, contact, facturatie en wettelijke administratie.',
    'De website wordt aangeboden via GitHub Pages. De afgeschermde aanvraag- en factuurregistratie gebruikt Google Apps Script en Google Sheets. Het onderzoek wordt uitgevoerd via de bestaande Claude-koppeling; de resultaten worden in de bestaande Google Drive-omgeving opgeslagen. Voor order- en startbevestigingen gebruikt de toepassing de geconfigureerde mailverzenddienst Resend. Bestelgegevens worden niet voor marketing gebruikt zonder een afzonderlijk verzoek.',
    'Het orderregister en de Drive-bestanden worden niet openbaar gemaakt voor deze bestelroute. Voor een beveiligde bestelstatus wordt een geheim, ordergebonden toegangstoken gebruikt. Deel die statuslink alleen met personen die de bestelling mogen bekijken.',
    'Factuurgegevens worden bewaard volgens de wettelijke administratieplicht. Overige gegevens worden bewaard zolang nodig voor de uitvoering, kwaliteitscontrole, afhandeling en eventuele geschillen; de verantwoordelijke stelt de concrete bewaartermijn vast. Voor vragen, inzage of andere privacyrechten: ' + m.email + '.'
  ].join('\n\n');
  return {version:ORDER_POLICY_VERSION_, terms, privacy,contact:m.email};
}

function orderConfig_() {
  const saved = props_().getProperty('ORDER_CONFIG');
  return saved ? upgradeCheckoutConfig_(JSON.parse(saved)) : defaultOrderConfig_();
}
