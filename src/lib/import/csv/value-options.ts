import { plainText, quoted } from './read-values';

import {
  FlightReasons,
  SeatClasses,
  SeatTypeLabels,
  SeatTypes,
} from '#lib/db/types.ts';
import { flightReasonLabel } from '#lib/flight/reasons.ts';
import { toTitleCase } from '#lib/utils/string.ts';

/** A flight field that only takes certain values. */
export type OptionColumnId = 'seatClass' | 'seat' | 'flightReason';
export type ValueOption = {
  value: string;
  label: string;
  /** Other words for it, besides its value and label. */
  names?: readonly string[];
};

const words = (names: string) => names.split('|');

const SEAT_CLASS_NAMES: Record<(typeof SeatClasses)[number], string[]> = {
  economy: words(
    'eco|econ|y|m|coach|economy class|touristenklasse|economica|economique|turista|okonomi',
  ),
  'economy+': words(
    'premium economy|economy plus|premium eco|eco plus|w|premium',
  ),
  business: words('c|j|biz|business class|affaires|negocios|ejecutiva'),
  first: words('f|first class|erste klasse|premiere|primera'),
  private: words('private jet|privat|prive|privado'),
};
const SEAT_TYPE_NAMES: Record<(typeof SeatTypes)[number], string[]> = {
  window: words(
    'fenster|fensterplatz|fenetre|hublot|ventana|ventanilla|vindue',
  ),
  aisle: words('gang|gangplatz|couloir|pasillo|midtergang'),
  middle: words('mitte|mittelplatz|milieu|medio|midte'),
  pilot: words('captain|pic|kapitan'),
  copilot: words('co pilot|first officer|fo|sic|copi'),
  jumpseat: words('jump seat'),
  other: words('andere|autre|otro|andet'),
};
const REASON_NAMES: Record<(typeof FlightReasons)[number], string[]> = {
  leisure: words(
    'vacation|holiday|holidays|personal|urlaub|ferien|freizeit|privat|loisirs|vacances|ocio|vacaciones|ferie|fritid',
  ),
  business: words(
    'work|business trip|geschaftlich|geschaftsreise|arbeit|dienstreise|travail|affaires|trabajo|negocios|arbejde',
  ),
  crew: words('besatzung|equipage|tripulacion|besaetning'),
  other: words('andere|sonstiges|autre|otro|andet'),
};

export const isOptionColumn = (id: string): id is OptionColumnId =>
  id === 'seatClass' || id === 'seat' || id === 'flightReason';

/** `ownReasons` are the importing user's own flight reasons. */
export const columnOptions = (
  id: OptionColumnId,
  ownReasons: readonly string[] = [],
): ValueOption[] => {
  if (id === 'seatClass')
    return SeatClasses.map((value) => ({
      value,
      label: toTitleCase(value),
      names: SEAT_CLASS_NAMES[value],
    }));
  if (id === 'seat')
    return SeatTypes.map((value) => ({
      value,
      label: SeatTypeLabels[value],
      names: SEAT_TYPE_NAMES[value],
    }));
  return [
    ...ownReasons.map((value) => ({ value, label: value })),
    ...FlightReasons.map((value) => ({
      value,
      label: flightReasonLabel(value),
      names: REASON_NAMES[value],
    })),
  ];
};

/** Keeps a plus, which `plainText` drops: `Economy+` isn't `Economy`. */
const optionText = (text: string) =>
  plainText(text.replaceAll('+', ' plus ')) || text.trim();

/*
 * The option a text names. The exact spelling comes first, for options that
 * only differ in their case, and then whatever reads the same.
 */
export const findOption = (
  text: string,
  options: readonly ValueOption[],
): ValueOption | null => {
  const exact = options.find(
    ({ value, label }) => value === text || label === text,
  );
  if (exact) return exact;
  const wanted = optionText(text);
  const same = options.filter(
    ({ value, label }) =>
      optionText(value) === wanted || optionText(label) === wanted,
  );
  if (same.length) return same.length === 1 ? same[0]! : null;
  return options.find(({ names }) => names?.includes(wanted)) ?? null;
};

/** The option chosen for a text, or null to leave the field empty. */
export type OptionChoices = Record<string, string | null>;

/** The options that texts name, by themselves or as the user chose. */
export const readOptions = (
  texts: string[],
  options: readonly ValueOption[],
  choices: OptionChoices = {},
) => {
  const values = new Set<string>();
  const problems: string[] = [];
  for (const text of texts) {
    const found = findOption(text, options)?.value;
    const chosen =
      found ?? (Object.hasOwn(choices, text) ? choices[text] : undefined);
    if (chosen && options.some(({ value }) => value === chosen))
      values.add(chosen);
    // Left empty on purpose isn't a problem.
    else if (chosen !== null) problems.push(`${quoted(text)} isn't an option`);
  }
  return { values: [...values], problems };
};

/** The value of a flight field that only takes certain values. */
export const readOptionValue = (
  text: string,
  options: readonly ValueOption[],
  choices?: OptionChoices,
): { value: string | null; problem?: string } => {
  const { values, problems } = readOptions([text], options, choices);
  return { value: values[0] ?? null, problem: problems[0] };
};
