import { beforeEach, describe, expect, test } from 'bun:test'
import { devSwitch } from '../src/devSwitch'
import { memoryStorage, stubGlobals } from '../src/testing'

// The browser, down to what a switch touches: the window it is put on,
// localStorage, a reload and the console.
const page: Record<string, unknown> = {}
const { storage, store } = memoryStorage()
let reloads = 0
let logged: string[] = []

stubGlobals(() => ({
    window: page,
    localStorage: storage,
    location: { reload: () => void reloads++ },
    console: { info: (line: string) => void logged.push(line) }
}))

beforeEach(() => {
    store.clear()
    reloads = 0
    logged = []
})

const flip = (on?: boolean | null): void => (page.setThing as (on?: boolean | null) => void)(on)

describe('devSwitch', () => {
    test('nothing stored answers null, saying nothing', () => {
        expect(devSwitch('setThing', 'dev:thing')).toBeNull()
        expect(logged).toEqual([])
    })

    test('the console function stores the switch and reloads; null clears it', () => {
        devSwitch('setThing', 'dev:thing')
        flip()
        expect(store.get('dev:thing')).toBe('true')
        flip(false)
        expect(store.get('dev:thing')).toBe('false')
        flip(null)
        expect(store.has('dev:thing')).toBe(false)
        expect(reloads).toBe(3)
    })

    test('a stored value is answered, and said in the console', () => {
        store.set('dev:thing', 'true')
        expect(devSwitch('setThing', 'dev:thing')).toBe(true)
        store.set('dev:thing', 'false')
        expect(devSwitch('setThing', 'dev:thing')).toBe(false)
        expect(logged).toEqual(['dev:thing: true — setThing(null) to clear', 'dev:thing: false — setThing(null) to clear'])
    })
})
