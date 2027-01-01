import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';

import {
  AIRPORT_DETAIL_NAMES,
  airportDetailLabel,
  type AirportDetailName,
  type AirportDetails,
} from '#lib/flight/fields.ts';
import type { FetchedSources } from '#lib/flight/lookup/fetched-times.ts';
import {
  ORDERED_TIME_FIELDS,
  planFill,
  toMinute,
  type FillInput,
} from '#lib/flight/fill-plan.ts';
import type { DetectedTrackTimes } from '#lib/track/event-times.ts';
import { mergeTimeWithDate } from '#lib/utils/datetime/index.ts';
import type { FlightFormData } from '#lib/zod/flight.ts';

/** Formats a timezone-aware datetime's time part for display. */
export type FormatTime = (date: TZDate) => string;

export type MergeChoice = 'current' | 'fetched';

export type MergeFieldKey =
  | 'from'
  | 'to'
  | 'airline'
  | 'aircraft'
  | 'aircraftReg'
  | 'departure'
  | 'arrival'
  | 'departureScheduled'
  | 'arrivalScheduled'
  | 'takeoffActual'
  | 'landingActual'
  | AirportDetailName;

export type MergeChoices = Partial<Record<MergeFieldKey, MergeChoice>>;

/** The value shown for one side of a conflict in the picker. */
export type MergeField = {
  key: MergeFieldKey;
  label: string;
  currentDisplay: string;
  fetchedDisplay: string;
};

/** Full state for a field, used to decide conflicts vs. auto-apply. */
export type MergeFieldState = MergeField & {
  currentPresent: boolean;
  fetchedPresent: boolean;
  equal: boolean;
};

/**
 * Minimal shape of a parsed lookup result that the merge logic needs. Kept
 * structural so this module stays decoupled from the Svelte component.
 */
export type LookupResultLike = Partial<AirportDetails> & {
  from: FlightFormData['from'];
  to: FlightFormData['to'];
  airline: FlightFormData['airline'];
  aircraftReg?: FlightFormData['aircraftReg'];
  departure: TZDate | null;
  arrival: TZDate | null;
  departureScheduled: TZDate | null;
  arrivalScheduled: TZDate | null;
  takeoffActual?: TZDate | null;
  landingActual?: TZDate | null;
};

type MergePlan = {
  states: MergeFieldState[];
  buildPatch: (choices: MergeChoices) => Partial<FlightFormData>;
};

export const FORM_DATE_FORMAT = "yyyy-MM-dd'T'00:00:00.000'Z'";

const isPresent = (value: string | null | undefined): boolean =>
  value !== null && value !== undefined && value.trim() !== '';

const airportDisplay = (airport: FlightFormData['from']): string =>
  airport ? airport.iata || airport.icao || airport.name : '';

const airlineDisplay = (airline: FlightFormData['airline']): string =>
  airline ? airline.name || airline.icao || '' : '';

const aircraftDisplay = (aircraft: FlightFormData['aircraft']): string =>
  aircraft ? aircraft.name : '';

const dateTimeDisplay = (date: TZDate, formatTime: FormatTime): string =>
  `${format(date, 'yyyy-MM-dd')} ${formatTime(date)}`;

const rawDateTimeDisplay = (
  dateIso: string | null,
  time: string | null,
): string => [dateIso?.slice(0, 10), time].filter(Boolean).join(' ');

const toDateTime = (
  dateIso: string | null,
  time: string | null,
  timeZone: string | null | undefined,
): TZDate | null => {
  if (!dateIso || !time || !timeZone) return null;
  try {
    return mergeTimeWithDate(dateIso, time, timeZone);
  } catch {
    return null;
  }
};

type MergePatch = Partial<FlightFormData>;
type TargetAirports = Pick<FlightFormData, 'from' | 'to'>;

/*
 * Display and patches for one field. Whether it is equal, a conflict or out of
 * order is decided by `planFill` from `input`, the same rules the API uses.
 */
type MergeDescriptor = MergeField & {
  currentPresent: boolean;
  input: FillInput<MergeFieldKey>;
  fetchedPatch: (targets: TargetAirports) => MergePatch;
  currentPatchForTargets?: (targets: TargetAirports) => MergePatch;
};

const dateTimeFields = {
  departure: { timeField: 'departureTime', airportField: 'from' },
  arrival: { timeField: 'arrivalTime', airportField: 'to' },
  departureScheduled: {
    timeField: 'departureScheduledTime',
    airportField: 'from',
  },
  arrivalScheduled: {
    timeField: 'arrivalScheduledTime',
    airportField: 'to',
  },
  takeoffActual: { timeField: 'takeoffActualTime', airportField: 'from' },
  landingActual: { timeField: 'landingActualTime', airportField: 'to' },
} as const;

type DateTimeFieldKey = keyof typeof dateTimeFields;

const dateTimePatch = (
  key: DateTimeFieldKey,
  source: TZDate,
  targetTimeZone: string | null | undefined,
): MergePatch => {
  const date = targetTimeZone
    ? new TZDate(source.getTime(), targetTimeZone)
    : source;
  const { timeField } = dateTimeFields[key];
  return {
    [key]: format(date, FORM_DATE_FORMAT),
    [timeField]: format(date, 'HH:mm'),
  } as MergePatch;
};

const dateTimeDescriptor = (
  key: DateTimeFieldKey,
  label: string,
  current: FlightFormData,
  fetched: TZDate | null,
  formatTime: FormatTime,
): MergeDescriptor => {
  const { timeField, airportField } = dateTimeFields[key];
  const currentDate = current[key];
  const currentTime = current[timeField];
  const currentTimeZone = current[airportField]?.tz;
  const currentDateTime = toDateTime(currentDate, currentTime, currentTimeZone);
  const currentDisplay = currentDateTime
    ? dateTimeDisplay(currentDateTime, formatTime)
    : rawDateTimeDisplay(currentDate, currentTime);
  const fetchedDisplay = fetched ? dateTimeDisplay(fetched, formatTime) : '';
  // Without an airport, a typed time is read in the source's timezone, so
  // the same wall-clock time counts as equal.
  const currentAt =
    currentDateTime ??
    toDateTime(currentDate, currentTime, fetched?.timeZone ?? null);

  // A date without a readable time still counts as set.
  let currentValue: string | null = null;
  if (currentAt) currentValue = new Date(currentAt).toISOString();
  else if (currentDate)
    currentValue = rawDateTimeDisplay(currentDate, currentTime);

  return {
    key,
    label,
    currentDisplay,
    fetchedDisplay,
    currentPresent: !!currentDate,
    input: {
      field: key,
      kind: 'time',
      current: currentValue,
      unreadable: !currentAt,
      proposed: fetched && toMinute(fetched),
    },
    fetchedPatch: (targets) =>
      fetched ? dateTimePatch(key, fetched, targets[airportField]?.tz) : {},
    currentPatchForTargets: (targets) => {
      const targetTimeZone = targets[airportField]?.tz;
      if (
        !currentDateTime ||
        !currentTimeZone ||
        !targetTimeZone ||
        currentTimeZone === targetTimeZone
      ) {
        return {};
      }
      return dateTimePatch(key, currentDateTime, targetTimeZone);
    },
  };
};

/*
 * A takeoff or landing time typed without its date still counts as a value,
 * so it goes to the conflict picker rather than being replaced.
 */
const eventTimeDescriptors = (
  current: FlightFormData,
  fetched: { takeoffActual: TZDate | null; landingActual: TZDate | null },
  formatTime: FormatTime,
): MergeDescriptor[] =>
  (
    [
      ['takeoffActual', 'Takeoff'],
      ['landingActual', 'Landing'],
    ] as const
  ).map(([key, label]) => {
    const descriptor = dateTimeDescriptor(
      key,
      label,
      current,
      fetched[key],
      formatTime,
    );
    const currentPresent =
      descriptor.currentPresent ||
      isPresent(current[dateTimeFields[key].timeField]);
    return {
      ...descriptor,
      currentPresent,
      input: {
        ...descriptor.input,
        current: currentPresent
          ? (descriptor.input.current ?? current[dateTimeFields[key].timeField])
          : null,
      } as FillInput<MergeFieldKey>,
    };
  });

const planFromDescriptors = (
  descriptors: MergeDescriptor[],
  targetsFor: (fetchedKeys: Set<MergeFieldKey>) => TargetAirports,
): MergePlan => {
  const inputs = descriptors.map((descriptor) => descriptor.input);
  const plan = (overwrite: MergeFieldKey[]) =>
    planFill(inputs, { overwrite, ordered: ORDERED_TIME_FIELDS });
  const { report } = plan([]);
  const states = descriptors.map(
    ({ key, label, currentDisplay, fetchedDisplay, currentPresent }) => {
      const action = report[key]?.action;
      return {
        key,
        label,
        currentDisplay,
        fetchedDisplay,
        currentPresent,
        // A value that would put an end before its start isn't offered.
        fetchedPresent: !!action && action !== 'skipped',
        equal: action === 'unchanged',
      };
    },
  );
  return {
    states,
    buildPatch: (choices) => {
      const chosen = descriptors
        .map((descriptor) => descriptor.key)
        .filter((key) => choices[key] === 'fetched');
      const fetchedKeys = new Set(plan(chosen).writes);
      const targets = targetsFor(fetchedKeys);
      const patch: MergePatch = {};

      for (const descriptor of descriptors) {
        if (fetchedKeys.has(descriptor.key)) {
          Object.assign(patch, descriptor.fetchedPatch(targets));
        } else if (descriptor.currentPatchForTargets) {
          Object.assign(patch, descriptor.currentPatchForTargets(targets));
        }
      }

      return patch;
    },
  };
};

/**
 * Build conflict state and the matching form patch from one set of descriptors.
 * Datetimes are converted into the final selected airport's timezone, so mixed
 * airport/time choices preserve the underlying instant.
 */
export function buildMergePlan(args: {
  current: FlightFormData;
  result: LookupResultLike;
  aircraft: FlightFormData['aircraft'];
  sources: FetchedSources;
  formatTime: FormatTime;
}): MergePlan {
  const { current, result, aircraft, sources, formatTime } = args;

  const entityState = <K extends 'from' | 'to' | 'airline' | 'aircraft'>(
    key: K,
    label: string,
    currentValue: FlightFormData[K],
    fetchedValue: FlightFormData[K],
    display: (value: FlightFormData[K]) => string,
  ): MergeDescriptor => ({
    key,
    label,
    currentDisplay: display(currentValue),
    fetchedDisplay: display(fetchedValue),
    currentPresent: !!currentValue,
    input: {
      field: key,
      kind: 'entity',
      current: currentValue && {
        id: currentValue.id,
        name: display(currentValue),
      },
      proposed: fetchedValue && {
        id: fetchedValue.id,
        name: display(fetchedValue),
      },
    },
    fetchedPatch: () => ({ [key]: fetchedValue }) as MergePatch,
  });

  const stringState = (
    key: 'aircraftReg' | AirportDetailName,
    label: string,
    currentValue: string | null | undefined,
    fetchedValue: string | null | undefined,
  ): MergeDescriptor => ({
    key,
    label,
    currentDisplay: currentValue ?? '',
    fetchedDisplay: fetchedValue ?? '',
    currentPresent: isPresent(currentValue),
    input: {
      field: key,
      kind: 'text',
      current: currentValue,
      proposed: fetchedValue,
    },
    fetchedPatch: () => ({ [key]: fetchedValue ?? null }) as MergePatch,
  });

  const descriptors: MergeDescriptor[] = [
    entityState(
      'from',
      'Departure airport',
      current.from,
      result.from,
      (value) => airportDisplay(value),
    ),
    entityState('to', 'Arrival airport', current.to, result.to, (value) =>
      airportDisplay(value),
    ),
    entityState(
      'airline',
      'Airline',
      current.airline,
      result.airline,
      (value) => airlineDisplay(value),
    ),
    entityState('aircraft', 'Aircraft', current.aircraft, aircraft, (value) =>
      aircraftDisplay(value),
    ),
    stringState(
      'aircraftReg',
      'Registration',
      current.aircraftReg,
      result.aircraftReg,
    ),
    dateTimeDescriptor(
      'departure',
      'Departure time',
      current,
      sources.departure,
      formatTime,
    ),
    dateTimeDescriptor(
      'arrival',
      'Arrival time',
      current,
      sources.arrival,
      formatTime,
    ),
    dateTimeDescriptor(
      'departureScheduled',
      'Scheduled departure',
      current,
      sources.departureScheduled,
      formatTime,
    ),
    dateTimeDescriptor(
      'arrivalScheduled',
      'Scheduled arrival',
      current,
      sources.arrivalScheduled,
      formatTime,
    ),
    ...eventTimeDescriptors(current, sources, formatTime),
    ...AIRPORT_DETAIL_NAMES.map((name) =>
      stringState(name, airportDetailLabel(name), current[name], result[name]),
    ),
  ];

  const plan = planFromDescriptors(descriptors, (fetchedKeys) => ({
    from: fetchedKeys.has('from') ? result.from : current.from,
    to: fetchedKeys.has('to') ? result.to : current.to,
  }));
  // A departure date without a time is what was searched for, so it follows
  // the flight that was found.
  const followsSchedule =
    !sources.departure &&
    current.departure &&
    !current.departureTime &&
    current.datePrecision === 'day';
  return {
    ...plan,
    buildPatch: (choices) => {
      const patch = plan.buildPatch(choices);
      return followsSchedule && patch.departureScheduled
        ? { ...patch, departure: patch.departureScheduled }
        : patch;
    },
  };
}

/*
 * A gate time from the track. A new flight has a departure date before it has
 * a time, so a date without one counts as empty if the track left that day.
 */
const trackGateDescriptor = (
  key: 'departure' | 'arrival',
  label: string,
  current: FlightFormData,
  detected: TZDate | null,
  formatTime: FormatTime,
): MergeDescriptor => {
  const descriptor = dateTimeDescriptor(
    key,
    label,
    current,
    detected,
    formatTime,
  );
  const onlyDate =
    !!detected &&
    !isPresent(current[dateTimeFields[key].timeField]) &&
    current[key]?.slice(0, 10) === format(detected, 'yyyy-MM-dd');
  return onlyDate
    ? {
        ...descriptor,
        currentPresent: false,
        input: {
          ...descriptor.input,
          current: null,
        } as typeof descriptor.input,
      }
    : descriptor;
};

export function buildTrackTimesMergePlan(args: {
  current: FlightFormData;
  detected: DetectedTrackTimes;
  formatTime: FormatTime;
}): MergePlan {
  const { current, detected, formatTime } = args;
  return planFromDescriptors(
    [
      trackGateDescriptor(
        'departure',
        'Gate departure',
        current,
        detected.departure,
        formatTime,
      ),
      ...eventTimeDescriptors(current, detected, formatTime),
      trackGateDescriptor(
        'arrival',
        'Gate arrival',
        current,
        detected.arrival,
        formatTime,
      ),
    ],
    () => current,
  );
}

/**
 * Puts the track's times in place of a lookup's, as they come from the flight
 * itself. A current time that differs from the track was set by the user, so
 * the lookup's value still goes to the conflict picker.
 */
export function preferTrackTimes(args: {
  current: FlightFormData;
  sources: FetchedSources;
  detected: DetectedTrackTimes;
}): FetchedSources {
  const { current, sources, detected } = args;
  const { states } = buildTrackTimesMergePlan({
    current,
    detected,
    formatTime: () => '',
  });
  const preferred = { ...sources };
  for (const state of states) {
    const key = state.key as keyof DetectedTrackTimes;
    if (state.fetchedPresent && !isConflict(state))
      preferred[key] = detected[key];
  }
  return preferred;
}

/** A field is a conflict when both sides have a differing value. */
export function isConflict(state: MergeFieldState): boolean {
  return state.currentPresent && state.fetchedPresent && !state.equal;
}

/** A field is added when only the fetched side has a value. */
export function isAdded(state: MergeFieldState): boolean {
  return state.fetchedPresent && !state.currentPresent;
}
