import { describe, expect, test } from 'bun:test'
import { itemStepper } from '../src/ItemStepper'

describe('itemStepper', () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id }))
    // A view of the six items holding the run of three from the second on,
    // loading the run of three holding a place, recording what it loads and
    // shows.
    const view = () => {
        let start = 1
        let held = items.slice(1, 4)
        const loaded: number[] = []
        const shown: [string, number][] = []
        const stepper = itemStepper({
            held: () => held,
            start: () => start,
            total: () => items.length,
            keyOf: item => item.id,
            load: async place => {
                loaded.push(place)
                start = Math.floor(place / 3) * 3
                held = items.slice(start, start + 3)
            },
            show: (item, place) => void shown.push([item.id, place])
        })
        // Takes the first item held out of the run, as a view removing it does.
        const shrink = () => void (held = held.slice(1))
        return {
            stepper,
            loaded,
            shown,
            shrink
        }
    }

    test('places a held item among all there are', () => {
        const { stepper } = view()
        expect(stepper.placeOf('b')).toBe(1)
        expect(stepper.placeOf('d')).toBe(3)
        expect(stepper.total()).toBe(6)
    })

    test('an item the view does not hold has no place', () => {
        expect(view().stepper.placeOf('a')).toBeNull()
    })

    test('brings an item held without loading, showing it', async () => {
        const { stepper, loaded, shown } = view()
        expect(await stepper.bring(2)).toEqual({ id: 'c' })
        expect(loaded).toEqual([])
        expect(shown).toEqual([['c', 2]])
    })

    test('brings an item outside the run held, either way, after loading its run', async () => {
        const { stepper, loaded, shown } = view()
        expect(await stepper.bring(0)).toEqual({ id: 'a' })
        expect(await stepper.bring(4)).toEqual({ id: 'e' })
        expect(loaded).toEqual([0, 4])
        expect(shown).toEqual([
            ['a', 0],
            ['e', 4]
        ])
    })

    test('loads anew a place past the end of a run shrunk since it loaded', async () => {
        const { stepper, loaded, shrink } = view()
        shrink()
        await stepper.bring(3)
        expect(loaded).toEqual([3])
    })
})
