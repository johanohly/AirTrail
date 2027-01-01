import { isAnyOf, uniq } from "./array.js";
import { isColumnOptionArray } from "./helpers.js";
import { memo } from "./memo.js";
import type {
	Column,
	ColumnConfig,
	ColumnDataType,
	ColumnOption,
	ElementType,
	FilterStrategy,
} from "./types.js";

class ColumnDataService<TData> {
	private data: TData[];
	private strategy: FilterStrategy;

	constructor(data: TData[], strategy: FilterStrategy) {
		this.data = data;
		this.strategy = strategy;
	}

	computeBaseOptions<TType extends ColumnDataType, TVal>(
		column: ColumnConfig<TData, TType, TVal>
	): ColumnOption[] {
		if (!isAnyOf(column.type, ["option", "multiOption"])) return [];

		if (this.strategy === "server" && !column.options) {
			throw new Error("column options are required for server-side filtering");
		}

		if (column.options) return column.options;

		const filtered = this.data
			.flatMap(column.accessor)
			.filter((v): v is NonNullable<TVal> => v !== undefined && v !== null);

		const uniqueValues = uniq(filtered);
		const columnOptions = column.transformValueToOptionFn
			? uniqueValues.map((m) =>
					column.transformValueToOptionFn!(m as ElementType<NonNullable<TVal>>)
				)
			: [];

		if (isColumnOptionArray(columnOptions)) return columnOptions;

		throw new Error(
			`[filter] [${column.id}] Either provide static options, a transformValueToOptionFn, or ensure the column data conforms to ColumnOption type`
		);
	}

	computeOrderedOptions<TType extends ColumnDataType, TVal>(
		column: ColumnConfig<TData, TType, TVal>
	): ColumnOption[] {
		const baseOptions = this.computeBaseOptions(column);
		const values = this.getValues(column);
		const facetedData = this.computeFacetedUniqueValues(column, values as any);
		const optionsWithCounts = baseOptions.map((option) => ({
			...option,
			count: facetedData?.get(option.value) || 0,
		}));

		return optionsWithCounts;
	}

	computeTransformedOptions<TType extends ColumnDataType, TVal>(
		column: ColumnConfig<TData, TType, TVal>
	): ColumnOption[] {
		const orderedOptions = this.computeOrderedOptions(column);
		if (!column.transformOptionsFn) return orderedOptions;
		return column.transformOptionsFn(orderedOptions);
	}

	getValues<TType extends ColumnDataType, TVal>(
		column: ColumnConfig<TData, TType, TVal>
	): ElementType<NonNullable<TVal>>[] {
		const memoizedAccessor = memo(
			() => [this.data],
			(deps) =>
				(deps[0] ?? [])
					.flatMap(column.accessor)
					.filter((v): v is NonNullable<TVal> => v !== undefined && v !== null) as ElementType<
					NonNullable<TVal>
				>[],
			{ key: `accessor-${column.id}` }
		);

		const raw = memoizedAccessor();
		if (!isAnyOf(column.type, ["option", "multiOption"])) return raw;

		if (column.options) {
			return raw
				.flatMap((v) => (Array.isArray(v) ? v : [v]))
				.map((v) => column.options?.find((o) => o.value === v)?.value)
				.filter((v) => v !== undefined && v !== null) as ElementType<NonNullable<TVal>>[];
		}

		if (column.transformValueToOptionFn) {
			return raw
				.flatMap((v) => (Array.isArray(v) ? v : [v]))
				.map((v) => column.transformValueToOptionFn!(v as ElementType<NonNullable<TVal>>).value)
				.filter((v) => v !== undefined && v !== null) as ElementType<NonNullable<TVal>>[];
		}

		if (isColumnOptionArray(raw)) return raw as ElementType<NonNullable<TVal>>[];

		throw new Error(
			`[filter] [${column.id}] Either provide static options, a transformValueToOptionFn, or ensure the column data conforms to ColumnOption type`
		);
	}

	computeFacetedUniqueValues<TType extends ColumnDataType, TVal>(
		column: ColumnConfig<TData, TType, TVal>,
		values: string[] | ColumnOption[]
	): Map<string, number> | undefined {
		if (!isAnyOf(column.type, ["option", "multiOption"])) return new Map<string, number>();
		if (this.strategy === "server") return column.facetedOptions;

		const acc = new Map<string, number>();
		if (isColumnOptionArray(values)) {
			for (const option of values) {
				acc.set(option.value, (acc.get(option.value) ?? 0) + 1);
			}
		} else {
			for (const option of values) {
				acc.set(option, (acc.get(option) ?? 0) + 1);
			}
		}
		return acc;
	}
}

export function createColumns<TData>(
	data: TData[],
	columnConfigs: ReadonlyArray<ColumnConfig<TData, any, any, any>>,
	strategy: FilterStrategy
): Column<TData>[] {
	return columnConfigs.map((columnConfig) => createColumn(columnConfig, data, strategy));
}

export function createColumn<TData>(
	columnConfig: ColumnConfig<TData, any, any, any>,
	data: TData[],
	strategy: FilterStrategy
): Column<TData> {
	const dataService = new ColumnDataService(data, strategy);
	const getValues = createMemoizedValues(columnConfig, dataService);
	const getUniqueValues = createMemoizedUniqueValues(columnConfig, dataService, getValues);
	const getOptions = createMemoizedOptions(columnConfig, dataService, getValues);

	const column: Column<TData> = {
		...columnConfig,
		getOptions,
		getValues,
		getFacetedUniqueValues: getUniqueValues,
		prefetchOptions: async () => {},
		prefetchValues: async () => {},
		prefetchFacetedUniqueValues: async () => {},
		_prefetchedOptionsCache: null,
		_prefetchedValuesCache: null,
		_prefetchedFacetedUniqueValuesCache: null,
	};

	if (strategy === "client") {
		setupPrefetchMethods(column, {
			getOptions,
			getValues,
			getUniqueValues,
		});
	}

	return column;
}

function createMemoizedOptions<TData>(
	columnConfig: ColumnConfig<TData, any, any, any>,
	dataService: ColumnDataService<TData>,
	getValues: () => ElementType<NonNullable<any>>[]
) {
	return memo(
		() => [
			dataService,
			columnConfig.options,
			columnConfig.transformValueToOptionFn,
			columnConfig.transformOptionsFn,
			getValues(),
		],
		() => dataService.computeTransformedOptions(columnConfig),
		{ key: `final-options-${columnConfig.id}` }
	);
}

function createMemoizedValues<TData>(
	columnConfig: ColumnConfig<TData, any, any, any>,
	dataService: ColumnDataService<TData>
) {
	return memo(
		() => [dataService],
		([service]) => service.getValues(columnConfig),
		{ key: `values-${columnConfig.id}` }
	);
}

function createMemoizedUniqueValues<TData>(
	columnConfig: ColumnConfig<TData, any, any, any>,
	dataService: ColumnDataService<TData>,
	getValues: () => ElementType<NonNullable<any>>[]
) {
	return memo(
		() => [getValues(), dataService],
		([values, service]) => service.computeFacetedUniqueValues(columnConfig, values as any),
		{ key: `faceted-${columnConfig.id}` }
	);
}

function setupPrefetchMethods<TData>(
	column: Column<TData>,
	methods: {
		getOptions: () => any;
		getValues: () => any;
		getUniqueValues: () => any;
	}
) {
	const { getOptions, getValues, getUniqueValues } = methods;

	column.prefetchOptions = async (): Promise<void> => {
		if (column._prefetchedOptionsCache) return;
		await new Promise((resolve) =>
			setTimeout(() => {
				column._prefetchedOptionsCache = getOptions();
				resolve(undefined);
			}, 0)
		);
	};

	column.prefetchValues = async (): Promise<void> => {
		if (column._prefetchedValuesCache) return;
		await new Promise((resolve) =>
			setTimeout(() => {
				column._prefetchedValuesCache = getValues();
				resolve(undefined);
			}, 0)
		);
	};

	column.prefetchFacetedUniqueValues = async (): Promise<void> => {
		if (column._prefetchedFacetedUniqueValuesCache) return;
		await new Promise((resolve) =>
			setTimeout(() => {
				column._prefetchedFacetedUniqueValuesCache = getUniqueValues() ?? null;
				resolve(undefined);
			}, 0)
		);
	};
}
