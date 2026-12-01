/**
 * A view's items stepped through one at a time, the view following each step:
 * what a viewer showing one item at a time steps through, in the view's own
 * order, across all the items it lists rather than those in sight. The viewer
 * holds the place of the item it shows, which stays good while the view loads
 * the run holding the next.
 */
export interface ItemStepper<T> {
    /** The place, among all the items the view lists, of one it holds; null for one it does not. */
    placeOf(id: string | number): number | null
    /** How many items the view lists. */
    total(): number
    /** Brings the item at the place into sight, loading what is needed, selects it alone, and resolves to it. */
    bring(place: number): Promise<T>
}

/** What a view holding a run of its items tells an ItemStepper over it. */
export interface SteppedView<T> {
    /** The items it holds, in its order. */
    held: () => T[]
    /** The place of the first of them among all there are. */
    start: () => number
    /** How many items there are. */
    total: () => number
    keyOf: (item: T) => string | number
    /** Loads the run of items holding the place, which those held do not. */
    load: (place: number) => Promise<void>
    /** Brings the item held at the place into sight, and selects it alone. */
    show: (item: T, place: number) => void
}

/** The ItemStepper of a view holding a run of its items. */
export const itemStepper = <T>({ held, start, total, keyOf, load, show }: SteppedView<T>): ItemStepper<T> => ({
    placeOf: id => {
        const index = held().findIndex(item => keyOf(item) === id)
        return index === -1 ? null : start() + index
    },
    total,
    // The place may lie past the run held where that run has shrunk since it
    // loaded (items taken out of it): it loads anew all the same.
    bring: async place => {
        if (place < start() || place >= start() + held().length) await load(place)
        const item = held()[place - start()]
        show(item, place)
        return item
    }
})
