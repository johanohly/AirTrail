import type { ColumnType } from "kysely";
export type Generated<T> = T extends ColumnType<infer S, infer I, infer U>
  ? ColumnType<S, I | undefined, U>
  : ColumnType<T, T | undefined, T>;
export type Timestamp = ColumnType<Date, Date | string, Date | string>;

export type access_role = {
    id: string;
    name: string;
    description: string | null;
    createdAt: Generated<Timestamp>;
    updatedAt: Generated<Timestamp>;
};
export type access_role_permission = {
    roleId: string;
    permission: string;
};
export type aircraft = {
    id: Generated<number>;
    /**
     * ICAO aircraft type code
     */
    name: string;
    icao: string | null;
    sourceId: string | null;
};
export type airline = {
    id: Generated<number>;
    name: string;
    icao: string | null;
    iata: string | null;
    iconPath: string | null;
    sourceId: string | null;
};
export type airport = {
    id: Generated<number>;
    icao: string;
    iata: string | null;
    lat: number;
    lon: number;
    tz: string;
    name: string;
    municipality: string | null;
    /**
     * @kyselyType('large_airport' | 'medium_airport' | 'small_airport' | 'heliport' | 'seaplane_base' | 'balloonport' | 'closed')
     */
    type: 'large_airport' | 'medium_airport' | 'small_airport' | 'heliport' | 'seaplane_base' | 'balloonport' | 'closed';
    /**
     * @kyselyType('EU' | 'NA' | 'SA' | 'AS' | 'AF' | 'OC' | 'AN')
     */
    continent: 'EU' | 'NA' | 'SA' | 'AS' | 'AF' | 'OC' | 'AN';
    country: string;
    custom: Generated<boolean>;
};
export type api_key = {
    id: Generated<number>;
    name: string;
    userId: string;
    key: string;
    createdAt: Generated<Timestamp>;
    lastUsed: Timestamp | null;
    scopes: string[];
};
export type app_config = {
    id: Generated<number>;
    config: Generated<unknown>;
};
export type authorization_settings = {
    id: Generated<number>;
    defaultRoleId: string;
    /**
     * @kyselyType('off' | 'on_create' | 'on_login')
     */
    oauthRoleMappingMode: Generated<'off' | 'on_create' | 'on_login'>;
};
export type calendar_feed = {
    id: Generated<number>;
    userId: string;
    token: string;
    reminderOffsetMinutes: number | null;
    showEmoji: Generated<boolean>;
    createdAt: Generated<Timestamp>;
    updatedAt: Generated<Timestamp>;
    lastFetched: Timestamp | null;
};
export type custom_field_definition = {
    id: Generated<number>;
    /**
     * @kyselyType('flight' | 'flight_passenger')
     */
    entityType: 'flight' | 'flight_passenger';
    key: string;
    label: string;
    description: string | null;
    /**
     * @kyselyType('text' | 'textarea' | 'number' | 'duration' | 'boolean' | 'date' | 'select' | 'multi-select' | 'airport' | 'airline' | 'aircraft')
     */
    fieldType: 'text' | 'textarea' | 'number' | 'duration' | 'boolean' | 'date' | 'select' | 'multi-select' | 'airport' | 'airline' | 'aircraft';
    required: Generated<boolean>;
    active: Generated<boolean>;
    order: Generated<number>;
    defaultValue: unknown | null;
    options: unknown | null;
    validationJson: unknown | null;
    createdAt: Generated<Timestamp>;
    updatedAt: Timestamp;
};
export type custom_field_value = {
    id: Generated<number>;
    fieldId: number;
    /**
     * @kyselyType('flight' | 'flight_passenger')
     */
    entityType: 'flight' | 'flight_passenger';
    entityId: string;
    value: unknown;
    createdAt: Generated<Timestamp>;
    updatedAt: Timestamp;
};
export type flight = {
    id: Generated<number>;
    date: string;
    /**
     * @kyselyType('day' | 'month' | 'year')
     */
    datePrecision: Generated<'day' | 'month' | 'year'>;
    /**
     * YYYY-MM-DDTHH:mm:ss.sssZ (ISO-8601)
     */
    departure: string | null;
    /**
     * YYYY-MM-DDTHH:mm:ss.sssZ (ISO-8601)
     */
    arrival: string | null;
    /**
     * YYYY-MM-DDTHH:mm:ss.sssZ (ISO-8601)
     */
    departureScheduled: string | null;
    /**
     * YYYY-MM-DDTHH:mm:ss.sssZ (ISO-8601)
     */
    arrivalScheduled: string | null;
    /**
     * YYYY-MM-DDTHH:mm:ss.sssZ (ISO-8601)
     */
    takeoffScheduled: string | null;
    /**
     * YYYY-MM-DDTHH:mm:ss.sssZ (ISO-8601)
     */
    takeoffActual: string | null;
    /**
     * YYYY-MM-DDTHH:mm:ss.sssZ (ISO-8601)
     */
    landingScheduled: string | null;
    /**
     * YYYY-MM-DDTHH:mm:ss.sssZ (ISO-8601)
     */
    landingActual: string | null;
    duration: number | null;
    /**
     * Kilometres, entered by hand. Takes precedence over the track and great-circle distance.
     */
    manualDistance: number | null;
    /**
     * Order among flights with the same date and precision and no time, set by moving a flight. Falls back to `id`.
     */
    sortKey: number | null;
    departureTerminal: string | null;
    departureGate: string | null;
    arrivalTerminal: string | null;
    arrivalGate: string | null;
    departureRunway: string | null;
    arrivalRunway: string | null;
    flightNumber: string | null;
    aircraftReg: string | null;
    note: string | null;
    fromId: number | null;
    toId: number | null;
    aircraftId: number | null;
    airlineId: number | null;
};
export type flight_passenger = {
    id: Generated<number>;
    flightId: number;
    userId: string | null;
    guestName: string | null;
    /**
     * @kyselyType('window' | 'aisle' | 'middle' | 'pilot' | 'copilot' | 'jumpseat' | 'other')
     */
    seat: 'window' | 'aisle' | 'middle' | 'pilot' | 'copilot' | 'jumpseat' | 'other' | null;
    /**
     * Seat number (e.g. 12A)
     */
    seatNumber: string | null;
    /**
     * @kyselyType('economy' | 'economy+' | 'business' | 'first' | 'private')
     */
    seatClass: 'economy' | 'economy+' | 'business' | 'first' | 'private' | null;
    flightReason: string | null;
};
export type flight_track = {
    flightId: number;
    track: unknown;
    /**
     * @kyselyType('gpx' | 'kml' | 'csv' | 'readsb')
     */
    sourceFormat: 'gpx' | 'kml' | 'csv' | 'readsb';
    sourceName: string | null;
    pointCount: number;
    /**
     * Kilometres flown along the track. Null until measured.
     */
    distance: number | null;
    createdAt: Generated<Timestamp>;
    updatedAt: Generated<Timestamp>;
};
export type oauth_access_token = {
    tokenHash: string;
    clientId: string;
    userId: string;
    grantId: string;
    refreshFamilyId: string | null;
    scopes: string[];
    resource: string;
    expiresAt: Timestamp;
    revokedAt: Timestamp | null;
    createdAt: Generated<Timestamp>;
};
export type oauth_authorization_code = {
    codeHash: string;
    clientId: string;
    userId: string;
    grantId: string;
    redirectUri: string;
    scopes: string[];
    resource: string;
    codeChallenge: string;
    expiresAt: Timestamp;
    usedAt: Timestamp | null;
    createdAt: Generated<Timestamp>;
};
export type oauth_authorization_request = {
    id: string;
    clientId: string;
    userId: string | null;
    redirectUri: string;
    scopes: string[];
    resource: string;
    state: string | null;
    codeChallenge: string;
    expiresAt: Timestamp;
    createdAt: Generated<Timestamp>;
};
export type oauth_client = {
    id: string;
    name: string;
    clientSecretHash: string | null;
    tokenEndpointAuthMethod: Generated<string>;
    /**
     * Whether a user has ever approved this client.
     */
    approved: Generated<boolean>;
    createdAt: Generated<Timestamp>;
};
export type oauth_client_redirect_uri = {
    clientId: string;
    redirectUri: string;
};
export type oauth_grant = {
    id: string;
    clientId: string;
    userId: string;
    resource: string;
    scopes: string[];
    createdAt: Generated<Timestamp>;
    updatedAt: Generated<Timestamp>;
};
export type oauth_link_token = {
    id: string;
    token: string;
    userId: string;
    oauthSub: string;
    expiresAt: Timestamp;
    createdAt: Generated<Timestamp>;
};
export type oauth_refresh_token = {
    tokenHash: string;
    clientId: string;
    userId: string;
    grantId: string;
    familyId: string;
    scopes: string[];
    resource: string;
    expiresAt: Timestamp;
    usedAt: Timestamp | null;
    revokedAt: Timestamp | null;
    createdAt: Generated<Timestamp>;
};
export type oauth_role_mapping = {
    id: Generated<number>;
    priority: number;
    name: Generated<string>;
    enabled: Generated<boolean>;
    /**
     * @kyselyType('userinfo' | 'id_token')
     */
    claimSource: 'userinfo' | 'id_token';
    claimPath: string;
    /**
     * @kyselyType('equals' | 'contains')
     */
    operator: 'equals' | 'contains';
    claimValue: string;
    roleId: string;
};
export type public_share = {
    id: Generated<number>;
    userId: string;
    slug: string;
    expiresAt: Timestamp | null;
    createdAt: Generated<Timestamp>;
    showMap: Generated<boolean>;
    showStats: Generated<boolean>;
    showFlightList: Generated<boolean>;
    /**
     * @kyselyType('all' | 'past' | 'upcoming' | 'custom')
     */
    flightSelection: Generated<'all' | 'past' | 'upcoming' | 'custom'>;
    dateFrom: string | null;
    dateTo: string | null;
    showFlightNumbers: Generated<boolean>;
    showAirlines: Generated<boolean>;
    showAircraft: Generated<boolean>;
    showTimes: Generated<boolean>;
    showTracks: Generated<boolean>;
    showDates: Generated<boolean>;
    showSeat: Generated<boolean>;
};
export type session = {
    id: string;
    expiresAt: Timestamp;
    userId: string;
};
export type user = {
    id: string;
    username: string;
    displayName: string;
    password: string | null;
    roleId: string | null;
    isOwner: Generated<boolean>;
    /**
     * @kyselyType('local' | 'oauth')
     */
    roleAssignmentSource: Generated<'local' | 'oauth'>;
    oauthId: string | null;
    /**
     * Short hash of the stored picture; null means the generated avatar.
     */
    avatarHash: string | null;
    /**
     * @kyselyType('upload' | 'oauth')
     */
    avatarSource: 'upload' | 'oauth' | null;
    /**
     * @kyselyType('km' | 'mi' | 'nm')
     */
    distanceUnit: Generated<'km' | 'mi' | 'nm'>;
    /**
     * @kyselyType('kt' | 'mph' | 'kmh' | 'ms')
     */
    windSpeedUnit: Generated<'kt' | 'mph' | 'kmh' | 'ms'>;
    /**
     * @kyselyType('c' | 'f')
     */
    temperatureUnit: Generated<'c' | 'f'>;
    /**
     * @kyselyType('hpa' | 'inhg')
     */
    pressureUnit: Generated<'hpa' | 'inhg'>;
    /**
     * @kyselyType('12h' | '24h' | 'auto')
     */
    timeFormat: Generated<'12h' | '24h' | 'auto'>;
    /**
     * @kyselyType('iso' | 'us' | 'eu' | 'auto')
     */
    dateFormat: Generated<'iso' | 'us' | 'eu' | 'auto'>;
    /**
     * @kyselyType('mon' | 'sun' | 'auto')
     */
    weekStartsOn: Generated<'mon' | 'sun' | 'auto'>;
    /**
     * @kyselyType('airport' | 'utc' | 'system')
     */
    flightTimeDisplay: Generated<'airport' | 'utc' | 'system'>;
    customFlightReasons: Generated<string[]>;
};
export type user_avatar = {
    userId: string;
    data: Buffer;
    updatedAt: Generated<Timestamp>;
};
export type user_recap = {
    userId: string;
    airportIds: number[];
    dismissedYear: number | null;
};
export type visited_country = {
    id: Generated<number>;
    /**
     * ISO 3166-1 alpha-2 or EU user-assigned country code
     */
    code: string;
    /**
     * @kyselyType('lived' | 'visited' | 'layover' | 'wishlist')
     */
    status: 'lived' | 'visited' | 'layover' | 'wishlist';
    note: string | null;
    userId: string;
};
export type DB = {
    accessRole: access_role;
    accessRolePermission: access_role_permission;
    aircraft: aircraft;
    airline: airline;
    airport: airport;
    apiKey: api_key;
    appConfig: app_config;
    authorizationSettings: authorization_settings;
    calendarFeed: calendar_feed;
    customFieldDefinition: custom_field_definition;
    customFieldValue: custom_field_value;
    flight: flight;
    flightPassenger: flight_passenger;
    flightTrack: flight_track;
    oauthAccessToken: oauth_access_token;
    oauthAuthorizationCode: oauth_authorization_code;
    oauthAuthorizationRequest: oauth_authorization_request;
    oauthClient: oauth_client;
    oauthClientRedirectUri: oauth_client_redirect_uri;
    oauthGrant: oauth_grant;
    oauthLinkToken: oauth_link_token;
    oauthRefreshToken: oauth_refresh_token;
    oauthRoleMapping: oauth_role_mapping;
    publicShare: public_share;
    session: session;
    user: user;
    userAvatar: user_avatar;
    userRecap: user_recap;
    visitedCountry: visited_country;
};
