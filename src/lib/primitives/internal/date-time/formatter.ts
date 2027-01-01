import { DateFormatter, type DateValue } from "@internationalized/date";
import { hasTime, isZonedDateTime, toDate } from "./utils.js";
import type { HourCycle, TimeValue } from "#lib/primitives/shared/date/types.js";
import { convertTimeValueToDateValue } from "./field/time-helpers.js";
import type { ReadableBox } from "svelte-toolbelt";

export type Formatter = ReturnType<typeof createFormatter>;
export type TimeFormatter = ReturnType<typeof createTimeFormatter>;

const defaultPartOptions: Intl.DateTimeFormatOptions = {
	year: "numeric",
	month: "numeric",
	day: "numeric",
	hour: "numeric",
	minute: "numeric",
	second: "numeric",
};

/**
 * AM or PM, however the locale writes it ("pm", "p.m."). Locales with a
 * 24-hour clock write neither and always get AM.
 */
function getDayPeriod(locale: string, date: Date, hourCycle: HourCycle | undefined): "AM" | "PM" {
	const options = {
		hour: "numeric",
		minute: "numeric",
		hourCycle: hourCycle === 24 ? "h23" : undefined,
	} as const;
	const read = (from: string) =>
		new DateFormatter(from, options).formatToParts(date).find((p) => p.type === "dayPeriod")
			?.value;
	return read(locale) !== undefined && read("en-US") === "PM" ? "PM" : "AM";
}

type CreateFormatterOptions = {
	initialLocale: string;
	monthFormat: ReadableBox<Intl.DateTimeFormatOptions["month"] | ((month: number) => string)>;
	yearFormat: ReadableBox<Intl.DateTimeFormatOptions["year"] | ((year: number) => string)>;
};

/**
 * Creates a wrapper around the `DateFormatter`, which is
 * an improved version of the {@link Intl.DateTimeFormat} API,
 * that is used internally by the various date builders to
 * easily format dates in a consistent way.
 *
 * @see [DateFormatter](https://react-spectrum.adobe.com/internationalized/date/DateFormatter.html)
 */
export function createFormatter(opts: CreateFormatterOptions) {
	let locale = opts.initialLocale;

	function setLocale(newLocale: string) {
		locale = newLocale;
	}

	function getLocale() {
		return locale;
	}

	function custom(date: Date, options: Intl.DateTimeFormatOptions) {
		return new DateFormatter(locale, options).format(date);
	}

	function selectedDate(date: DateValue, includeTime = true) {
		if (hasTime(date) && includeTime) {
			return custom(toDate(date), {
				dateStyle: "long",
				timeStyle: "long",
			});
		} else {
			return custom(toDate(date), {
				dateStyle: "long",
			});
		}
	}

	function fullMonthAndYear(date: Date) {
		if (
			typeof opts.monthFormat.current !== "function" &&
			typeof opts.yearFormat.current !== "function"
		) {
			return new DateFormatter(locale, {
				month: opts.monthFormat.current,
				year: opts.yearFormat.current,
			}).format(date);
		}
		const formattedMonth =
			typeof opts.monthFormat.current === "function"
				? opts.monthFormat.current(date.getMonth() + 1)
				: new DateFormatter(locale, { month: opts.monthFormat.current }).format(date);
		const formattedYear =
			typeof opts.yearFormat.current === "function"
				? opts.yearFormat.current(date.getFullYear())
				: new DateFormatter(locale, { year: opts.yearFormat.current }).format(date);

		return `${formattedMonth} ${formattedYear}`;
	}

	function fullMonth(date: Date) {
		return new DateFormatter(locale, { month: "long" }).format(date);
	}

	function fullYear(date: Date) {
		return new DateFormatter(locale, { year: "numeric" }).format(date);
	}

	function toParts(date: DateValue, options?: Intl.DateTimeFormatOptions) {
		if (isZonedDateTime(date)) {
			return new DateFormatter(locale, {
				...options,
				timeZone: date.timeZone,
			}).formatToParts(toDate(date));
		} else {
			return new DateFormatter(locale, options).formatToParts(toDate(date));
		}
	}

	function dayOfWeek(date: Date, length: Intl.DateTimeFormatOptions["weekday"] = "narrow") {
		return new DateFormatter(locale, { weekday: length }).format(date);
	}

	function dayPeriod(date: Date, hourCycle: HourCycle | undefined = undefined) {
		return getDayPeriod(locale, date, hourCycle);
	}

	function part(
		dateObj: DateValue,
		type: Intl.DateTimeFormatPartTypes,
		options: Intl.DateTimeFormatOptions = {}
	) {
		const opts = { ...defaultPartOptions, ...options };
		const parts = toParts(dateObj, opts);
		const part = parts.find((p) => p.type === type);
		return part ? part.value : "";
	}

	return {
		setLocale,
		getLocale,
		fullMonth,
		fullYear,
		fullMonthAndYear,
		toParts,
		custom,
		part,
		dayPeriod,
		selectedDate,
		dayOfWeek,
	};
}

export function createTimeFormatter(initialLocale: string) {
	let locale = initialLocale;

	function setLocale(newLocale: string) {
		locale = newLocale;
	}

	function getLocale() {
		return locale;
	}

	function custom(date: Date, options: Intl.DateTimeFormatOptions) {
		return new DateFormatter(locale, options).format(date);
	}

	function selectedTime(date: TimeValue) {
		return custom(toDate(convertTimeValueToDateValue(date)), {
			timeStyle: "long",
		});
	}

	function toParts(timeValue: TimeValue, options?: Intl.DateTimeFormatOptions) {
		const dateValue = convertTimeValueToDateValue(timeValue);

		if (isZonedDateTime(dateValue)) {
			return new DateFormatter(locale, {
				...options,
				timeZone: dateValue.timeZone,
			}).formatToParts(toDate(dateValue));
		} else {
			return new DateFormatter(locale, options).formatToParts(toDate(dateValue));
		}
	}

	function dayPeriod(date: Date, hourCycle: HourCycle | undefined = undefined) {
		return getDayPeriod(locale, date, hourCycle);
	}

	function part(
		dateObj: TimeValue,
		type: Intl.DateTimeFormatPartTypes,
		options: Intl.DateTimeFormatOptions = {}
	) {
		const opts = { ...defaultPartOptions, ...options };
		const parts = toParts(dateObj, opts);
		const part = parts.find((p) => p.type === type);
		return part ? part.value : "";
	}

	return {
		setLocale,
		getLocale,
		toParts,
		custom,
		part,
		dayPeriod,
		selectedTime,
	};
}
