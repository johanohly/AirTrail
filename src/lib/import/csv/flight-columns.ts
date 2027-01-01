import {
  AIRPORT_DETAIL_NAMES,
  airportDetailLabel,
  type AirportDetailName,
} from '#lib/flight/fields.ts';

export const COLUMN_GROUPS = [
  'Date and time',
  'Route',
  'Flight',
  'You on this flight',
  'Airport details',
] as const;
type ColumnGroup = (typeof COLUMN_GROUPS)[number];

/** What the values of a column look like, to tell columns apart. */
export type ColumnKind =
  | 'date'
  | 'day'
  | 'month'
  | 'year'
  | 'time'
  | 'duration'
  | 'place'
  | 'seatType'
  | 'text';

/** A time of the flight, dated by the flight date or the arrival date. */
export const TIME_COLUMNS = {
  departure: 'departure',
  arrival: 'arrival',
  departureScheduled: 'departure',
  arrivalScheduled: 'arrival',
  takeoffScheduled: 'departure',
  takeoffActual: 'departure',
  landingScheduled: 'arrival',
  landingActual: 'arrival',
} as const;
export type TimeColumnId = keyof typeof TIME_COLUMNS;

export type FlightColumnId =
  | TimeColumnId
  | AirportDetailName
  | 'date'
  | 'day'
  | 'month'
  | 'year'
  | 'arrivalDate'
  | 'duration'
  | 'from'
  | 'to'
  | 'route'
  | 'flightNumber'
  | 'airline'
  | 'aircraft'
  | 'aircraftReg'
  | 'note'
  | 'seatClass'
  | 'seat'
  | 'seatNumber'
  | 'flightReason';

export type FlightColumn = {
  id: FlightColumnId;
  label: string;
  group: ColumnGroup;
  kind: ColumnKind;
  /** What files call it, in English, German, French, Spanish and Danish. */
  names: readonly string[];
  /** Left out of the template, where another column says the same. */
  alternative?: boolean;
};

const column = (
  group: ColumnGroup,
  kind: ColumnKind,
  id: FlightColumnId,
  label: string,
  names: string,
  alternative = false,
): FlightColumn => ({
  id,
  label,
  group,
  kind,
  names: names.split('|').filter(Boolean),
  ...(alternative ? { alternative } : {}),
});

// A file can use these for the airport or for the time. The values decide.
const DEPARTURE = 'dep|departure|abflug|ab|start|depart|salida|afgang';
const ARRIVAL = 'arr|arrival|ankunft|an|arrivee|llegada|ankomst';

/*
 * The names are compared without case, accents and punctuation. Where two
 * columns go by the same name, the first one that the values fit is meant.
 */
export const FLIGHT_COLUMNS: readonly FlightColumn[] = [
  column(
    'Date and time',
    'date',
    'date',
    'Flight date',
    'date|date of flight|departure date|dep date|flugdatum|datum|abflugdatum|date du vol|date de depart|fecha|fecha de vuelo|fecha de salida|dato|flydato|afgangsdato',
  ),
  column(
    'Date and time',
    'day',
    'day',
    'Day of the date',
    'day|dd|tag|jour|dia|dag',
    true,
  ),
  column(
    'Date and time',
    'month',
    'month',
    'Month of the date',
    'month|mm|monat|mois|mes|maned',
    true,
  ),
  column(
    'Date and time',
    'year',
    'year',
    'Year of the date',
    'year|yy|yyyy|jahr|annee|ano|ar',
    true,
  ),
  column(
    'Date and time',
    'time',
    'departure',
    'Departure time',
    `${DEPARTURE}|dep time|time of departure|off block|off blocks|off block time|block off|blocks off|atd|aobt|out|abflugzeit|abflug zeit|heure de depart|heure depart|hora de salida|hora salida|afgangstid|off chocks|chocks off`,
  ),
  column(
    'Date and time',
    'time',
    'arrival',
    'Arrival time',
    `${ARRIVAL}|arr time|time of arrival|on block|on blocks|on block time|block on|blocks on|ata|aibt|in|ankunftszeit|ankunft zeit|heure d arrivee|heure arrivee|hora de llegada|hora llegada|ankomsttid|on chocks|chocks on`,
  ),
  column(
    'Date and time',
    'date',
    'arrivalDate',
    'Arrival date',
    'arr date|date of arrival|ankunftsdatum|date d arrivee|fecha de llegada|ankomstdato',
  ),
  column(
    'Date and time',
    'duration',
    'duration',
    'Flight duration',
    'duration|total time|total flight time|total time of flight|total|flight time|block time|flugzeit|flugdauer|dauer|blockzeit|gesamtzeit|duree|duree du vol|temps de vol|temps total|duracion|tiempo de vuelo|tiempo total|varighed|flyvetid|samlet tid',
  ),
  column(
    'Date and time',
    'time',
    'departureScheduled',
    'Scheduled departure',
    'std|sobt|scheduled departure time|departure scheduled|planmassiger abflug|depart prevu|salida programada|planlagt afgang',
  ),
  column(
    'Date and time',
    'time',
    'arrivalScheduled',
    'Scheduled arrival',
    'sta|sibt|scheduled arrival time|arrival scheduled|planmassige ankunft|arrivee prevue|llegada programada|planlagt ankomst',
  ),
  column(
    'Date and time',
    'time',
    'takeoffActual',
    'Actual takeoff',
    'takeoff|take off|takeoff time|take off time|off|atot|startzeit|start time|heure de decollage|decollage|hora de despegue|despegue|starttid',
  ),
  column(
    'Date and time',
    'time',
    'landingActual',
    'Actual landing',
    'landing|landing time|on|aldt|landezeit|landung|heure d atterrissage|atterrissage|hora de aterrizaje|aterrizaje|landingstid',
  ),
  column(
    'Date and time',
    'time',
    'takeoffScheduled',
    'Scheduled takeoff',
    'takeoff scheduled|stot|ctot',
  ),
  column(
    'Date and time',
    'time',
    'landingScheduled',
    'Scheduled landing',
    'landing scheduled|sldt',
  ),
  column(
    'Route',
    'place',
    'from',
    'Departure airport',
    `${DEPARTURE}|from|origin|departure place|place of departure|departure aerodrome|departure airport code|origin airport|adep|von|abflugort|abflughafen|startort|startflugplatz|de|aeroport de depart|lieu de depart|origine|provenance|origen|aeropuerto de salida|aeropuerto de origen|desde|fra|afgangslufthavn`,
  ),
  column(
    'Route',
    'place',
    'to',
    'Arrival airport',
    `${ARRIVAL}|to|destination|dest|arrival place|place of arrival|arrival aerodrome|arrival airport code|destination airport|ades|nach|ankunftsort|ankunftsflughafen|zielflughafen|landeort|zielort|ziel|a|aeroport d arrivee|lieu d arrivee|destino|aeropuerto de llegada|aeropuerto de destino|hasta|til|ankomstlufthavn`,
  ),
  column(
    'Route',
    'place',
    'route',
    'Both airports in one column',
    'route|routing|sector|leg|strecke|flugstrecke|trajet|ruta|trayecto|rute',
    true,
  ),
  column(
    'Flight',
    'text',
    'flightNumber',
    'Flight number',
    'flight|flight no|flight nr|flight code|flt|flt no|flt number|flug|flugnummer|flugnr|flug nr|vol|numero de vol|n de vol|vuelo|numero de vuelo|n de vuelo|fly|flynummer|rutenummer',
  ),
  column(
    'Flight',
    'text',
    'airline',
    'Airline',
    'operator|carrier|company|fluggesellschaft|airline code|compagnie|compagnie aerienne|aerolinea|compania|flyselskab|selskab',
  ),
  column(
    'Flight',
    'text',
    'aircraft',
    'Aircraft type',
    'aircraft|type|ac type|a c type|type of aircraft|aircraft model|make model|make and model|aircraft make model|airplane|plane|flugzeug|flugzeugtyp|muster|typ|avion|type d avion|type avion|modelo|tipo de avion|tipo|fly type|flytype',
  ),
  column(
    'Flight',
    'text',
    'aircraftReg',
    'Registration',
    'reg|aircraft registration|aircraft reg|tail|tail number|tail no|ident|aircraft ident|aircraft id|a c reg|ac reg|kennzeichen|immatriculation|immatriculation avion|matricula|registrering|registreringsnummer',
  ),
  column(
    'Flight',
    'text',
    'note',
    'Note',
    'notes|remark|remarks|comment|comments|remarks and endorsements|notiz|notizen|bemerkung|bemerkungen|anmerkungen|kommentar|remarques|observations|commentaire|commentaires|notas|nota|observaciones|comentarios|noter|bemaerkninger',
  ),
  column(
    'You on this flight',
    'text',
    'seatClass',
    'Seat class',
    'class|cabin|cabin class|travel class|ticket class|klasse|reiseklasse|classe|cabine|clase|cabina|rejseklasse',
  ),
  column(
    'You on this flight',
    'seatType',
    'seat',
    'Seat position',
    'seat|sitz|siege|asiento|saede|seat type|seat position|sitztyp|sitzposition|type de siege|tipo de asiento|saedetype',
  ),
  column(
    'You on this flight',
    'text',
    'seatNumber',
    'Seat number',
    'seat no|seat nr|seat|sitz|sitzplatz|sitznummer|siege|numero de siege|asiento|numero de asiento|saede|saedenummer',
  ),
  column(
    'You on this flight',
    'text',
    'flightReason',
    'Reason',
    'flight reason|purpose|trip type|grund|zweck|reisegrund|motif|raison|motivo|proposito|formal|arsag',
  ),
  ...AIRPORT_DETAIL_NAMES.map((name) =>
    column(
      'Airport details',
      'text',
      name,
      airportDetailLabel(name),
      name.startsWith('departure')
        ? airportDetailLabel(name).toLowerCase().replace('departure', 'dep')
        : airportDetailLabel(name).toLowerCase().replace('arrival', 'arr'),
    ),
  ),
];

const COLUMNS_BY_ID = new Map<string, FlightColumn>(
  FLIGHT_COLUMNS.map((column) => [column.id, column]),
);

export const flightColumn = (id: FlightColumnId) => COLUMNS_BY_ID.get(id)!;

export const isFlightColumnId = (id: string): id is FlightColumnId =>
  COLUMNS_BY_ID.has(id);
