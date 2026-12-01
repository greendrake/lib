import { describe, expect, test } from 'bun:test'
import { createTreeStore, type TreeNode, type TreeNodeId } from '../src/treeStore'

// A source tree, each node's children under its id (null: the roots), its
// levels served as rows carrying the node's title and whether it has children.
// Fetches resolve at once, or, held, as the test releases them.
const source = (tree: [TreeNodeId | null, string[]][]) => {
    const children = new Map(tree)
    const titles = new Map<TreeNodeId, string>()
    const fetched: (TreeNodeId | null)[] = []
    let held: { parent: TreeNodeId | null; release: () => void }[] | null = null
    const row = (id: TreeNodeId): TreeNode => ({
        id,
        title: titles.get(id) ?? String(id),
        expandable: !!children.get(id)?.length
    })
    const loader = async (parent: TreeNodeId | null): Promise<TreeNode[]> => {
        fetched.push(parent)
        if (held) await new Promise<void>(release => held!.push({ parent, release }))
        return (children.get(parent) ?? []).map(row)
    }
    return {
        children,
        titles,
        fetched,
        row,
        store: createTreeStore(loader, 'id'),
        hold: () => void (held = []),
        // Releases a held fetch of the level — the first held, or the last —
        // letting its microtasks run.
        release: async (parent: TreeNodeId | null, which: 'first' | 'last' = 'first') => {
            const of = held!.filter(f => f.parent === parent)
            const fetch = which === 'first' ? of[0] : of.at(-1)!
            held!.splice(held!.indexOf(fetch), 1)
            fetch.release()
            await Promise.resolve()
        }
    }
}

// root ─┬─ a ── a1
//       └─ b ── b1
// other
const fixture = () =>
    source([
        [null, ['root', 'other']],
        ['root', ['a', 'b']],
        ['a', ['a1']],
        ['b', ['b1']]
    ])

const ids = (nodes: TreeNode[] | undefined) => nodes?.map(n => n.id)

const loadAll = async (s: ReturnType<typeof fixture>) => {
    for (const parent of [null, 'root', 'a', 'b']) await s.store.load(parent)
}

describe('createTreeStore', () => {
    test('loads a level once, its nodes held', async () => {
        const s = fixture()
        expect(s.store.level(null)).toBeUndefined()
        await s.store.load(null)
        await s.store.load(null)
        expect(s.fetched).toEqual([null])
        expect(ids(s.store.level(null))).toEqual(['root', 'other'])
        expect(s.store.node('root')).toEqual({
            id: 'root',
            title: 'root',
            expandable: true
        })
        expect(s.store.idOf(s.store.node('other')!)).toBe('other')
    })

    test('tells a level loading while it is fetched', async () => {
        const s = fixture()
        s.hold()
        const loading = s.store.load(null)
        expect(s.store.loading(null)).toBe(true)
        await s.release(null)
        await loading
        expect(s.store.loading(null)).toBe(false)
    })

    test('reads where a node shows and the trunk down to it', async () => {
        const s = fixture()
        await loadAll(s)
        s.children.get('b')!.push('a1')
        await s.store.refresh({ levels: ['b'] })
        expect(s.store.parentsOf('a1')).toEqual(['a', 'b'])
        expect(s.store.parentsOf('root')).toEqual([null])
        expect(ids(s.store.trunk('a1'))).toEqual(['root', 'a', 'a1'])
    })

    test('a refresh fetches the levels loaded and those of held nodes, the root level only loaded, and skips the rest', async () => {
        const s = fixture()
        s.store.pin(s.row('root'))
        await s.store.load('root')
        s.fetched.length = 0
        await s.store.refresh({ levels: [null, 'root', 'a', 'a1', 'nowhere'] })
        // a is held under root; a1 is not, its level unloaded.
        expect(s.fetched).toEqual(['root', 'a'])
        expect(s.store.level(null)).toBeUndefined()
        expect(ids(s.store.level('a'))).toEqual(['a1'])
        expect(s.store.level('a1')).toBeUndefined()
    })

    test("a refresh's level replaces the held one, its records the held ones", async () => {
        const s = fixture()
        await loadAll(s)
        s.children.set('root', ['b', 'a', 'c'])
        s.titles.set('a', 'renamed')
        await s.store.refresh({ levels: ['root'] })
        expect(ids(s.store.level('root'))).toEqual(['b', 'a', 'c'])
        expect(s.store.node('a')!.title).toBe('renamed')
        // A node's children stay loaded across a reorder.
        expect(ids(s.store.level('a'))).toEqual(['a1'])
    })

    test('a patch merges into the held record, keeping what it lacks; one of a node not held does nothing', async () => {
        const s = fixture()
        await loadAll(s)
        const before = s.store.revision
        s.store.patch({ id: 'a', title: 'renamed' })
        expect(s.store.node('a')).toEqual({
            id: 'a',
            title: 'renamed',
            expandable: true
        })
        expect(s.store.revision).toBe(before + 1)
        s.store.patch({ id: 'nowhere', title: 'x' })
        expect(s.store.node('nowhere')).toBeUndefined()
        expect(s.store.revision).toBe(before + 1)
    })

    test('gone nodes leave every level, their descendants going with them but those another loaded parent holds', async () => {
        const s = fixture()
        await loadAll(s)
        await s.store.load('a1')
        // b1 shows under a1 as well as under b.
        s.children.set('a1', ['b1'])
        await s.store.refresh({ levels: ['a1'] })
        s.children.set('root', ['b'])
        await s.store.refresh({ levels: ['root'], gone: ['a'] })
        expect(ids(s.store.level('root'))).toEqual(['b'])
        expect(s.store.node('a')).toBeUndefined()
        expect(s.store.node('a1')).toBeUndefined()
        expect(s.store.level('a')).toBeUndefined()
        expect(s.store.level('a1')).toBeUndefined()
        expect(s.store.parentsOf('b1')).toEqual(['b'])
    })

    test('a gone node leaves the levels no refresh fetches, as one with two parents does', async () => {
        const s = fixture()
        await loadAll(s)
        s.children.get('b')!.push('a1')
        await s.store.refresh({ levels: ['b'] })
        s.children.set('a', [])
        s.children.set('b', ['b1'])
        await s.store.refresh({ levels: ['a'], gone: ['a1'] })
        expect(ids(s.store.level('a'))).toEqual([])
        expect(ids(s.store.level('b'))).toEqual(['b1'])
        expect(s.store.node('a1')).toBeUndefined()
    })

    test('a pinned node stays held outside any level until unpinned as often as pinned, or gone', async () => {
        const s = fixture()
        s.store.pin(s.row('root'))
        s.store.pin(s.row('root'))
        await s.store.load('root')
        expect(ids(s.store.level('root'))).toEqual(['a', 'b'])
        s.store.unpin('root')
        expect(s.store.node('root')).toBeDefined()
        s.store.unpin('root')
        expect(s.store.node('root')).toBeUndefined()
        expect(s.store.node('a')).toBeUndefined()
        expect(s.store.level('root')).toBeUndefined()

        s.store.pin(s.row('other'))
        await s.store.refresh({ levels: [null], gone: ['other'] })
        expect(s.store.node('other')).toBeUndefined()
        // Its view's unpin finds no pin left.
        s.store.unpin('other')
        expect(s.store.node('other')).toBeUndefined()
    })

    for (const first of ['root', 'b'] as const) {
        test(`a node moved between two levels keeps its loaded children, the ${first} level's fetch landing first`, async () => {
            const s = fixture()
            await loadAll(s)
            s.children.set('root', ['b'])
            s.children.get('b')!.push('a')
            s.hold()
            const refresh = s.store.refresh({ levels: ['root', 'b'] })
            await s.release(first)
            expect(ids(s.store.level('root'))).toEqual(['a', 'b'])
            await s.release(first === 'root' ? 'b' : 'root')
            await refresh
            expect(ids(s.store.level('root'))).toEqual(['b'])
            expect(ids(s.store.level('b'))).toEqual(['b1', 'a'])
            expect(ids(s.store.level('a'))).toEqual(['a1'])
        })
    }

    test("a vanished node's children, lifted into its parent's level, keep their loaded children", async () => {
        const s = fixture()
        await loadAll(s)
        await s.store.load('a1')
        s.children.set('root', ['a1', 'b'])
        s.children.delete('a')
        await s.store.refresh({ levels: ['root'], gone: ['a'] })
        expect(ids(s.store.level('root'))).toEqual(['a1', 'b'])
        expect(s.store.level('a1')).toEqual([])
        expect(s.store.level('a')).toBeUndefined()
    })

    test('a refreshAll fetches every loaded level, and every pinned node through its fetcher, anew, at once', async () => {
        const s = fixture()
        s.store.pin(s.row('root'))
        await s.store.load('root')
        await s.store.load('a')
        s.fetched.length = 0
        for (const id of ['root', 'a', 'a1']) s.titles.set(id, id.toUpperCase())
        const asked: TreeNodeId[] = []
        await s.store.refreshAll(async id => {
            asked.push(id)
            return s.row(id)
        })
        expect(s.fetched).toEqual(['root', 'a'])
        expect(asked).toEqual(['root'])
        expect(ids(s.store.level('root'))).toEqual(['a', 'b'])
        expect(['root', 'a', 'a1'].map(id => s.store.node(id)!.title)).toEqual(['ROOT', 'A', 'A1'])
        expect([s.store.revision, s.store.rootsRevision]).toEqual([1, 1])
    })

    test('a node unpinned while a refreshAll fetches it is not held again', async () => {
        const s = fixture()
        s.store.pin(s.row('root'))
        let release!: () => void
        const refresh = s.store.refreshAll(async id => {
            await new Promise<void>(resolve => (release = resolve))
            return s.row(id)
        })
        s.store.unpin('root')
        release()
        await refresh
        expect(s.store.node('root')).toBeUndefined()
    })

    test('a load predating a refresh of its level leaves what the refresh placed', async () => {
        const s = fixture()
        await s.store.load(null)
        s.hold()
        const load = s.store.load('root')
        s.children.set('root', ['b'])
        const refresh = s.store.refresh({ levels: ['root'] })
        // The refresh's fetch lands first, then the load's.
        await s.release('root', 'last')
        await refresh
        expect(ids(s.store.level('root'))).toEqual(['b'])
        await s.release('root')
        await load
        expect(ids(s.store.level('root'))).toEqual(['b'])
    })

    test('a load whose parent went meanwhile places nothing', async () => {
        const s = fixture()
        await s.store.load(null)
        s.hold()
        const load = s.store.load('other')
        s.children.set(null, ['root'])
        const refresh = s.store.refresh({ levels: [null], gone: ['other'] })
        await s.release(null)
        await refresh
        await s.release('other')
        await load
        expect(s.store.level('other')).toBeUndefined()
    })

    test('the revision bumps when a refresh or a patch changes what the store holds, never on a load; the roots revision on every refresh naming the root level, loaded or not', async () => {
        const s = fixture()
        s.store.pin(s.row('root'))
        await s.store.load('root')
        expect([s.store.revision, s.store.rootsRevision]).toEqual([0, 0])
        await s.store.refresh({ levels: ['root'] })
        expect([s.store.revision, s.store.rootsRevision]).toEqual([0, 0])
        s.children.get('root')!.push('c')
        await s.store.refresh({ levels: ['root'] })
        expect([s.store.revision, s.store.rootsRevision]).toEqual([1, 0])
        await s.store.refresh({ levels: [null] })
        expect([s.store.revision, s.store.rootsRevision]).toEqual([1, 1])
        expect(s.store.level(null)).toBeUndefined()
        s.store.patch({ id: 'a', title: 'a' })
        expect(s.store.revision).toBe(1)
        // A held node's unloaded level placed is a change: its node's
        // expandable is outdated by it.
        await s.store.refresh({ levels: ['b'] })
        expect(s.store.revision).toBe(2)
    })
})
