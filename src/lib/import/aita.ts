import { differenceInSeconds, format, isValid } from 'date-fns';

import type { Airline, SeatClasses } from '#lib/db/types.ts';
import {
  createFlightCollector,
  findMapped,
} from '#lib/import/flight-collector.ts';
import type { PlatformOptions } from '#lib/import/model.ts';
import { getAirlineByIata } from '#lib/utils/data/airlines.ts';
import { getAirportByIata } from '#lib/utils/data/airports/cache.ts';
import { parseLocalISO } from '#lib/utils/datetime/index.ts';

const AITA_SEAT_CLASS_MAP: Record<string, (typeof SeatClasses)[number]> = {
  FIRST: 'first',
  BUSINESS: 'business',
  PLUS: 'economy+',
  ECONOMY: 'economy',
  ECOLIGHT: 'economy',
};

/**
 * The lines with flights, each with whose trip it is. A trip starts with its
 * `Ownership`, and lists its flights between `flights:` and `hotels:`.
 */
const readFlightLines = (input: string) => {
  const flightLines: { owner: string; line: string }[] = [];
  let owner: string | undefined;
  let isInFlights = false;
  for (const line of input.split(/\r\n|\r|\n/)) {
    const text = line.trim();
    const trip = /^Ownership\.(\w+);/.exec(line);
    if (trip) {
      owner = trip[1];
      isInFlights = text.endsWith(' flights:');
    } else if (text === 'flights:') {
      isInFlights = true;
    } else if (text === 'hotels:') {
      isInFlights = false;
    } else if (owner && isInFlights && text) {
      flightLines.push({ owner, line });
    }
  }
  return flightLines;
};

export const processAITAFile = async (
  input: string,
  options: PlatformOptions,
) => {
  const flightPattern =
    /^([^;\n\r]*);(\w*);.*?;(\w{2,4};\d{1,4});(\w*);(\w{3});(\w{3});([\d\-T:]+);([\d\-T:]+);([\d\-T:]+);([\d\-T:]+);(.*)/;

  const collector = createFlightCollector();
  let skippedRows = 0;

  for (const { owner, line } of readFlightLines(input)) {
    if (options.filterOwner && owner !== 'MINE') continue;
    const match = flightPattern.exec(line);
    if (!match) {
      console.warn('Skipping a line that is not a whole flight:', line);
      skippedRows++;
      continue;
    }
    const [
      ,
      rawSeatClass,
      rawSeat,
      flightNumber,
      ,
      rawFrom,
      rawTo,
      rawDeparture,
      rawArrival,
    ] = match;

    const from = await findMapped(
      options.airportMapping,
      rawFrom,
      getAirportByIata,
    );
    const to = await findMapped(
      options.airportMapping,
      rawTo,
      getAirportByIata,
    );

    const departure = rawDeparture
      ? parseLocalISO(rawDeparture, 'UTC')
      : undefined;
    const arrival = rawArrival ? parseLocalISO(rawArrival, 'UTC') : undefined;

    if (
      !flightNumber ||
      !departure ||
      !arrival ||
      !isValid(departure) ||
      !isValid(arrival)
    ) {
      console.error('Invalid flight details:', match);
      skippedRows++;
      continue;
    }

    const airlineIata = flightNumber.split(';')[0];
    const mappedAirline = airlineIata
      ? options.airlineMapping?.[airlineIata]
      : undefined;
    let airline: Airline | null = mappedAirline || null;
    if (!airline && options.airlineFromFlightNumber && airlineIata) {
      airline = (await getAirlineByIata(airlineIata)) ?? null;
    }

    const seatNumber = rawSeat && rawSeat !== 'None' ? rawSeat : null;
    let seatClass = null;
    if (rawSeatClass) {
      const cleanSeatClass = rawSeatClass.replace(/\s/g, '').split('(')[0];
      seatClass = AITA_SEAT_CLASS_MAP?.[cleanSeatClass ?? 'noop'] ?? null;
    }

    collector.add(
      {
        date: format(departure, 'yyyy-MM-dd'),
        from,
        to,
        departure,
        arrival,
        duration: differenceInSeconds(arrival, departure),
        flightNumber: flightNumber?.replace(';', ''),
        airline,
        passenger: {
          seatNumber,
          seatClass,
        },
      },
      { from: rawFrom, to: rawTo, airline: airlineIata },
    );
  }

  return collector.result({ skippedRows });
};
