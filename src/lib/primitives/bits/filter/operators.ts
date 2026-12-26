import type {
	ColumnDataType,
	FilterDetails,
	FilterOperators,
	FilterValues,
} from "./types.js";

export const DEFAULT_OPERATORS: Record<
	ColumnDataType,
	Record<"single" | "multiple", FilterOperators[ColumnDataType]>
> = {
	date: {
		single: "is",
		multiple: "is between",
	},
	option: {
		single: "is",
		multiple: "is any of",
	},
	multiOption: {
		single: "include",
		multiple: "include any of",
	},
};

export const optionFilterOperators = {
	is: {
		key: "filters.option.is",
		value: "is",
		target: "single",
		singularOf: "is any of",
	},
	"is not": {
		key: "filters.option.isNot",
		value: "is not",
		target: "single",
		singularOf: "is none of",
	},
	"is any of": {
		key: "filters.option.isAnyOf",
		value: "is any of",
		target: "multiple",
		pluralOf: "is",
	},
	"is none of": {
		key: "filters.option.isNoneOf",
		value: "is none of",
		target: "multiple",
		pluralOf: "is not",
	},
} as const satisfies FilterDetails<"option">;

export const multiOptionFilterOperators = {
	include: {
		key: "filters.multiOption.include",
		value: "include",
		target: "single",
		singularOf: "include any of",
	},
	exclude: {
		key: "filters.multiOption.exclude",
		value: "exclude",
		target: "single",
		singularOf: "exclude if any of",
	},
	"include any of": {
		key: "filters.multiOption.includeAnyOf",
		value: "include any of",
		target: "multiple",
		pluralOf: "include",
	},
	"exclude if all": {
		key: "filters.multiOption.excludeIfAll",
		value: "exclude if all",
		target: "multiple",
		pluralOf: "exclude",
	},
	"include all of": {
		key: "filters.multiOption.includeAllOf",
		value: "include all of",
		target: "multiple",
		pluralOf: "include",
	},
	"include exactly": {
		key: "filters.multiOption.includeExactly",
		value: "include exactly",
		target: "any",
	},
	"exclude if any of": {
		key: "filters.multiOption.excludeIfAnyOf",
		value: "exclude if any of",
		target: "multiple",
		pluralOf: "exclude",
	},
	"exclude exactly": {
		key: "filters.multiOption.excludeExactly",
		value: "exclude exactly",
		target: "any",
	},
} as const satisfies FilterDetails<"multiOption">;

export const dateFilterOperators = {
	is: {
		key: "filters.date.is",
		value: "is",
		target: "single",
		singularOf: "is between",
	},
	"is not": {
		key: "filters.date.isNot",
		value: "is not",
		target: "single",
		singularOf: "is not between",
	},
	"is before": {
		key: "filters.date.isBefore",
		value: "is before",
		target: "single",
		singularOf: "is between",
	},
	"is on or after": {
		key: "filters.date.isOnOrAfter",
		value: "is on or after",
		target: "single",
		singularOf: "is between",
	},
	"is after": {
		key: "filters.date.isAfter",
		value: "is after",
		target: "single",
		singularOf: "is between",
	},
	"is on or before": {
		key: "filters.date.isOnOrBefore",
		value: "is on or before",
		target: "single",
		singularOf: "is between",
	},
	"is between": {
		key: "filters.date.isBetween",
		value: "is between",
		target: "multiple",
		pluralOf: "is",
	},
	"is not between": {
		key: "filters.date.isNotBetween",
		value: "is not between",
		target: "multiple",
		pluralOf: "is not",
	},
} as const satisfies FilterDetails<"date">;

export const filterTypeOperatorDetails: { [key in ColumnDataType]: FilterDetails<key> } = {
	date: dateFilterOperators,
	option: optionFilterOperators,
	multiOption: multiOptionFilterOperators,
};

export function determineNewOperator<TType extends ColumnDataType>(
	type: TType,
	oldVals: FilterValues<TType>,
	nextVals: FilterValues<TType>,
	currentOperator: FilterOperators[TType]
): FilterOperators[TType] {
	const a =
		Array.isArray(oldVals) && Array.isArray(oldVals[0]) ? oldVals[0].length : oldVals.length;
	const b =
		Array.isArray(nextVals) && Array.isArray(nextVals[0])
			? nextVals[0].length
			: nextVals.length;

	if (a === b || (a >= 2 && b >= 2) || (a <= 1 && b <= 1)) return currentOperator;

	const opDetails = filterTypeOperatorDetails[type][currentOperator];
	if (a < b && b >= 2) return opDetails.singularOf ?? currentOperator;
	if (a > b && b <= 1) return opDetails.pluralOf ?? currentOperator;
	return currentOperator;
}
