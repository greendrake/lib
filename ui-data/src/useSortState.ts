import { isRef, ref, type Ref } from 'vue'
import type { ColumnDefinition, Sort, SortDir } from './InfiniteScrollTable.types'

export type ColumnOptions<T = Record<string, unknown>> = Omit<ColumnDefinition<T>, 'field' | 'label' | 'sortable' | 'sortIcon' | 'onHeaderClick'> & {
    /**
     * Sort field sent to the backend when it differs from `field`
     * (e.g. field 'display_name' sorting by 'name'); `false` makes the
     * column unsortable. Defaults to `field`.
     */
    sortKey?: string | false
}

export interface SortState {
    /** The order: what a table's `sort` takes, and its loader is handed. */
    sort: Ref<Sort>
    /** Same field flips direction; a new field takes over with its default direction. */
    toggleSort: (field: string) => void
    sortIcon: (field: string) => string | undefined
    /**
     * ColumnDefinition factory wired to this sort state (header click toggles,
     * icon reflects). Build the columns array inside a `computed` so the icons
     * track state changes.
     */
    column: <T = Record<string, unknown>>(field: string, label: string, options?: ColumnOptions<T>) => ColumnDefinition<T>
    /** The columns wired to this sort state as `column` wires one, those `sortable` tells sorting by their own field, the rest unsortable. */
    columns: <T = Record<string, unknown>>(columns: ColumnDefinition<T>[], sortable: (field: string) => boolean) => ColumnDefinition<T>[]
}

/**
 * The order of a list: a ref given (a writable computed, say) is the state
 * itself, mirrored both ways; an order given seeds a ref of its own.
 */
export const useSortState = (initial: Sort | Ref<Sort>, defaultDir: SortDir | ((field: string) => SortDir) = 'asc'): SortState => {
    const sort = isRef(initial) ? initial : ref<Sort>({ ...initial })

    const toggleSort = (field: string): void => {
        if (sort.value.by === field) {
            sort.value = { by: field, dir: sort.value.dir === 'asc' ? 'desc' : 'asc' }
        } else {
            sort.value = { by: field, dir: typeof defaultDir === 'function' ? defaultDir(field) : defaultDir }
        }
    }

    const sortIcon = (field: string): string | undefined => (sort.value.by === field ? (sort.value.dir === 'asc' ? '▲' : '▼') : undefined)

    const column = <T = Record<string, unknown>>(field: string, label: string, options: ColumnOptions<T> = {}): ColumnDefinition<T> => {
        const { sortKey = field, ...rest } = options
        return {
            field,
            label,
            sortable: sortKey !== false,
            ...(sortKey === false ? {} : { onHeaderClick: () => toggleSort(sortKey), sortIcon: sortIcon(sortKey) }),
            ...rest
        }
    }

    const columns = <T = Record<string, unknown>>(defs: ColumnDefinition<T>[], sortable: (field: string) => boolean): ColumnDefinition<T>[] => defs.map(({ field, label, ...cell }) => column<T>(field, label, { sortKey: sortable(field) ? field : false, ...cell }))

    return {
        sort,
        toggleSort,
        sortIcon,
        column,
        columns
    }
}
