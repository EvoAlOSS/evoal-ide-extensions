/**
 * The numbers of the memory model and the statistics that the views compute from them.
 */

/**
 * @param value A value of the memory model, e.g. a fitness value, an objective or a metric. Non-finite
 *   numbers are written as the strings `"NaN"`, `"Infinity"` and `"-Infinity"`.
 * @returns The value as a finite number, or `undefined` if it is not finite or no number.
 */
export function finiteOf(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/**
 * @returns Whether the value is a number of the memory model that is not finite, as a number or as one of
 *   the strings that stand for it.
 */
export function isNonFinite(value: unknown): boolean {
    if(typeof value === 'number') {
        return !Number.isFinite(value);
    }

    return value === 'NaN' || value === 'Infinity' || value === '-Infinity';
}

/**
 * The five numbers of a box plot: the minimum, the quartiles, the median and the maximum.
 */
export interface FiveNumbers {
    readonly min: number;
    readonly q1: number;
    readonly median: number;
    readonly q3: number;
    readonly max: number;
}

/**
 * Computes the quartiles by linear interpolation between the order statistics, as R (type 7) and NumPy do by
 *   default.
 *
 * @param values Finite numbers.
 * @returns The five numbers, or `undefined` if there are no values.
 */
export function fiveNumbersOf(values: readonly number[]): FiveNumbers | undefined {
    if(values.length === 0) {
        return undefined;
    }

    const ordered = [...values].sort((a, b) => a - b);

    return {
        min: ordered[0],
        q1: quantileOf(ordered, 0.25),
        median: quantileOf(ordered, 0.5),
        q3: quantileOf(ordered, 0.75),
        max: ordered[ordered.length - 1]
    };
}

/**
 * @param ordered Finite numbers in ascending order, at least one.
 * @param p The probability, from 0 to 1.
 * @returns The quantile by linear interpolation between the order statistics at the position `(n - 1) * p`.
 */
export function quantileOf(ordered: readonly number[], p: number): number {
    const position = (ordered.length - 1) * p;
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    const fraction = position - lower;

    return ordered[lower] + (ordered[upper] - ordered[lower]) * fraction;
}

/**
 * The covariance and the Pearson correlation of each pair of variables.
 */
export interface Correlations {
    /** The sample covariance (divided by n - 1), by row and column. */
    readonly covariance: readonly (readonly number[])[];
    /**
     * The Pearson correlation by row and column, `undefined` for a variable with zero variance, which
     *   has no correlation.
     */
    readonly correlation: readonly (readonly (number | undefined)[])[];
}

/**
 * @param rows The observations, each with one finite value per variable, at least two.
 * @returns The covariance and the correlation of the variables.
 */
export function correlationsOf(rows: readonly (readonly number[])[]): Correlations {
    const count = rows.length;
    const width = rows[0]?.length ?? 0;
    const means = Array.from({ length: width }, (_, column) => rows.reduce((sum, row) => sum + row[column], 0) / count);
    const covariance = Array.from({ length: width }, (_, i) => Array.from({ length: width }, (_, j) => {
        const sum = rows.reduce((total, row) => total + (row[i] - means[i]) * (row[j] - means[j]), 0);
        return sum / (count - 1);
    }));
    const correlation = covariance.map((row, i) => row.map((value, j) => {
        const deviations = Math.sqrt(covariance[i][i] * covariance[j][j]);
        if(!(deviations > 0)) {
            return undefined;
        }

        // rounding can leave the range by a little
        return Math.max(-1, Math.min(1, value / deviations));
    }));

    return { covariance, correlation };
}
