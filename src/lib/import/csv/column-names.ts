/*
 * What files call each flight field, in English, German, French, Spanish and
 * Danish. Compared without case, accents and punctuation.
 */
// A file can use these for the airport or for the time. The values decide.
const DEPARTURE = 'dep|departure|abflug|ab|start|depart|salida|afgang';
const ARRIVAL = 'arr|arrival|ankunft|an|arrivee|llegada|ankomst';

export const COLUMN_NAMES = {
  date: 'date|date of flight|departure date|dep date|flugdatum|datum|abflugdatum|date du vol|date de depart|fecha|fecha de vuelo|fecha de salida|dato|flydato|afgangsdato',
  day: 'day|dd|tag|jour|dia|dag',
  month: 'month|mm|monat|mois|mes|maned',
  year: 'year|yy|yyyy|jahr|annee|ano|ar',
  departure: `${DEPARTURE}|dep time|time of departure|off block|off blocks|off block time|block off|blocks off|atd|aobt|out|abflugzeit|abflug zeit|heure de depart|heure depart|hora de salida|hora salida|afgangstid|off chocks|chocks off`,
  arrival: `${ARRIVAL}|arr time|time of arrival|on block|on blocks|on block time|block on|blocks on|ata|aibt|in|ankunftszeit|ankunft zeit|heure d arrivee|heure arrivee|hora de llegada|hora llegada|ankomsttid|on chocks|chocks on`,
  arrivalDate:
    'arr date|date of arrival|ankunftsdatum|date d arrivee|fecha de llegada|ankomstdato',
  duration:
    'duration|total time|total flight time|total time of flight|total|flight time|block time|flugzeit|flugdauer|dauer|blockzeit|gesamtzeit|duree|duree du vol|temps de vol|temps total|duracion|tiempo de vuelo|tiempo total|varighed|flyvetid|samlet tid',
  departureScheduled:
    'std|sobt|scheduled departure time|departure scheduled|planmassiger abflug|depart prevu|salida programada|planlagt afgang',
  arrivalScheduled:
    'sta|sibt|scheduled arrival time|arrival scheduled|planmassige ankunft|arrivee prevue|llegada programada|planlagt ankomst',
  takeoffActual:
    'takeoff|take off|takeoff time|take off time|off|atot|startzeit|start time|heure de decollage|decollage|hora de despegue|despegue|starttid',
  landingActual:
    'landing|landing time|on|aldt|landezeit|landung|heure d atterrissage|atterrissage|hora de aterrizaje|aterrizaje|landingstid',
  takeoffScheduled: 'takeoff scheduled|stot|ctot',
  landingScheduled: 'landing scheduled|sldt',
  from: `${DEPARTURE}|from|origin|departure place|place of departure|departure aerodrome|departure airport code|origin airport|adep|von|abflugort|abflughafen|startort|startflugplatz|de|aeroport de depart|lieu de depart|origine|provenance|origen|aeropuerto de salida|aeropuerto de origen|desde|fra|afgangslufthavn`,
  to: `${ARRIVAL}|to|destination|dest|arrival place|place of arrival|arrival aerodrome|arrival airport code|destination airport|ades|nach|ankunftsort|ankunftsflughafen|zielflughafen|landeort|zielort|ziel|a|aeroport d arrivee|lieu d arrivee|destino|aeropuerto de llegada|aeropuerto de destino|hasta|til|ankomstlufthavn`,
  route:
    'route|routing|sector|leg|strecke|flugstrecke|trajet|ruta|trayecto|rute',
  flightNumber:
    'flight|flight no|flight nr|flight code|flt|flt no|flt number|flug|flugnummer|flugnr|flug nr|vol|numero de vol|n de vol|vuelo|numero de vuelo|n de vuelo|fly|flynummer|rutenummer',
  airline:
    'operator|carrier|company|fluggesellschaft|airline code|compagnie|compagnie aerienne|aerolinea|compania|flyselskab|selskab',
  aircraft:
    'aircraft|type|ac type|a c type|type of aircraft|aircraft model|make model|make and model|aircraft make model|airplane|plane|flugzeug|flugzeugtyp|muster|typ|avion|type d avion|type avion|modelo|tipo de avion|tipo|fly type|flytype',
  aircraftReg:
    'reg|aircraft registration|aircraft reg|tail|tail number|tail no|ident|aircraft ident|aircraft id|a c reg|ac reg|kennzeichen|immatriculation|immatriculation avion|matricula|registrering|registreringsnummer',
  note: 'notes|remark|remarks|comment|comments|remarks and endorsements|notiz|notizen|bemerkung|bemerkungen|anmerkungen|kommentar|remarques|observations|commentaire|commentaires|notas|nota|observaciones|comentarios|noter|bemaerkninger',
  seatClass:
    'class|cabin|cabin class|travel class|ticket class|klasse|reiseklasse|classe|cabine|clase|cabina|rejseklasse',
  seat: 'seat|sitz|siege|asiento|saede|seat position|sitztyp|sitzposition|type de siege|tipo de asiento|saedetype',
  seatNumber:
    'seat no|seat nr|seat|sitz|sitzplatz|sitznummer|siege|numero de siege|asiento|numero de asiento|saede|saedenummer',
  flightReason:
    'flight reason|purpose|trip type|grund|zweck|reisegrund|motif|raison|motivo|proposito|formal|arsag',
};
