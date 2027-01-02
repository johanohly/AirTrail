import { router } from '../trpc';

import { userRouter } from './user';

import { aircraftRouter } from '#lib/server/routes/aircraft.ts';
import { airlineRouter } from '#lib/server/routes/airline.ts';
import { airportRouter } from '#lib/server/routes/airport.ts';
import { autocompleteRouter } from '#lib/server/routes/autocomplete.ts';
import { calendarRouter } from '#lib/server/routes/calendar.ts';
import { customFieldRouter } from '#lib/server/routes/custom-field.ts';
import { flightRouter } from '#lib/server/routes/flight.ts';
import { flightTrackRouter } from '#lib/server/routes/flight-track.ts';
import { oauthRouter } from '#lib/server/routes/oauth.ts';
import { recapRouter } from '#lib/server/routes/recap.ts';
import { shareRouter } from '#lib/server/routes/share.ts';
import { sqlRouter } from '#lib/server/routes/sql.ts';
import { visitedCountriesRouter } from '#lib/server/routes/visited-countries.ts';
import { weatherRouter } from '#lib/server/routes/weather.ts';
import { roleRouter } from '#lib/server/routes/role.ts';

export const appRouter = router({
  user: userRouter,
  aircraft: aircraftRouter,
  airline: airlineRouter,
  airport: airportRouter,
  flight: flightRouter,
  flightTrack: flightTrackRouter,
  customField: customFieldRouter,
  oauth: oauthRouter,
  autocomplete: autocompleteRouter,
  calendar: calendarRouter,
  share: shareRouter,
  recap: recapRouter,
  visitedCountries: visitedCountriesRouter,
  sql: sqlRouter,
  weather: weatherRouter,
  role: roleRouter,
});

export type AppRouter = typeof appRouter;
