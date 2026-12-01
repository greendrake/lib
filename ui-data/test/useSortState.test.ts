import { describe, expect, test } from 'bun:test'
import { computed, ref } from 'vue'
import type { Sort } from '../src/InfiniteScrollTable.types'
import { useSortState } from '../src/useSortState'

describe('useSortState', () => {
    test('an order given seeds a state of its own', () => {
        const initial: Sort = { by: 'created', dir: 'desc' }
        const { sort, toggleSort } = useSortState(initial)
        toggleSort('created')
        expect(sort.value).toEqual({ by: 'created', dir: 'asc' })
        expect(initial).toEqual({ by: 'created', dir: 'desc' })
    })

    test('the same field flips; a new one takes over with its default direction', () => {
        const { sort, toggleSort, sortIcon } = useSortState({ by: 'created', dir: 'desc' }, field => (field === 'size' ? 'desc' : 'asc'))
        expect(sortIcon('created')).toBe('▼')
        toggleSort('name')
        expect(sort.value).toEqual({ by: 'name', dir: 'asc' })
        expect(sortIcon('name')).toBe('▲')
        expect(sortIcon('created')).toBeUndefined()
        toggleSort('size')
        expect(sort.value).toEqual({ by: 'size', dir: 'desc' })
    })

    test('a ref given is the state, mirrored both ways', () => {
        const held = ref<Sort>({ by: 'a', dir: 'asc' })
        const writes: Sort[] = []
        const model = computed<Sort>({
            get: () => held.value,
            set: s => {
                writes.push(s)
                held.value = s
            }
        })
        const { sort, toggleSort, sortIcon } = useSortState(model)
        toggleSort('a')
        expect(writes).toEqual([{ by: 'a', dir: 'desc' }])
        held.value = { by: 'b', dir: 'asc' }
        expect(sort.value).toEqual({ by: 'b', dir: 'asc' })
        expect(sortIcon('b')).toBe('▲')
    })

    test('columns wires the sortable ones alone', () => {
        const { sort, columns } = useSortState({ by: 'name', dir: 'asc' })
        const formatter = (v: unknown) => String(v)
        const [name, label] = columns(
            [
                {
                    field: 'name',
                    label: 'Name',
                    formatter
                },
                { field: 'label', label: 'Label' }
            ],
            field => field !== 'label'
        )
        expect(name).toMatchObject({
            field: 'name',
            label: 'Name',
            sortable: true,
            sortIcon: '▲',
            formatter
        })
        expect(label).toEqual({
            field: 'label',
            label: 'Label',
            sortable: false
        })
        name.onHeaderClick!()
        expect(sort.value).toEqual({ by: 'name', dir: 'desc' })
    })
})
