import { ref, shallowReactive } from 'vue'

// Node shape (whatever the loader returns) must carry at least:
//   - its id, under the store's idField
//   - expandable — whether it has children to load
export interface TreeNode {
    expandable: boolean
    [key: string]: unknown
}

export type TreeNodeId = string | number

/** One level of a tree: a node's children, or the root level for null. */
export type TreeLoader = (parentId: TreeNodeId | null) => Promise<TreeNode[]>

/** A change the source made to the tree: the levels to fetch anew, and the nodes it deleted. */
export interface TreeChange {
    levels?: (TreeNodeId | null)[]
    gone?: TreeNodeId[]
}

/**
 * A tree's nodes as loaded, one record per node, and its loaded levels, each
 * a list of node ids under its parent's id (null: the root level). Every view
 * of the tree reads it, so a change shows in all of them at once.
 */
export interface TreeStore {
    /** A node's id, read from its idField. */
    idOf(node: TreeNode): TreeNodeId
    /** A loaded level's nodes; undefined while the level is not loaded. */
    level(parent: TreeNodeId | null): TreeNode[] | undefined
    /** A held node: one a loaded level holds, or a pinned one. */
    node(id: TreeNodeId): TreeNode | undefined
    /** The loaded levels holding a node: the parents it shows under, null for the root level. */
    parentsOf(id: TreeNodeId): (TreeNodeId | null)[]
    /** The nodes from the top down to a held node, through each node's first parent. */
    trunk(id: TreeNodeId): TreeNode[]
    /** Whether a level is being fetched. */
    loading(parent: TreeNodeId | null): boolean
    /** Bumps when a refresh or a patch changes what the store holds. */
    readonly revision: number
    /** Bumps on every refresh naming the root level, and every refreshAll. */
    readonly rootsRevision: number
    /** Loads a level not loaded yet. */
    load(parent: TreeNodeId | null): Promise<void>
    /** Takes in a change: fetches its levels, then applies them and its gone nodes at once. */
    refresh(change: TreeChange): Promise<void>
    /** Takes in a change of what every node shows: fetches every loaded level, and every pinned node through `node`, then applies them at once. */
    refreshAll(node: (id: TreeNodeId) => Promise<TreeNode>): Promise<void>
    /** Merges a record of a held node into it, keeping the fields the record lacks. */
    patch(record: Record<string, unknown>): void
    /** Holds a node outside any level: a view's top node no loaded level holds. Pins count. */
    pin(node: TreeNode): void
    unpin(id: TreeNodeId): void
}

export function createTreeStore(loader: TreeLoader, idField: string): TreeStore {
    // Records are replaced, never mutated, and levels' id lists too: a view
    // reading either follows each change.
    const records = shallowReactive(new Map<TreeNodeId, TreeNode>())
    const levels = shallowReactive(new Map<TreeNodeId | null, TreeNodeId[]>())
    const fetching = shallowReactive(new Map<TreeNodeId | null, number>())
    const pins = new Map<TreeNodeId, number>()
    const revision = ref(0)
    const rootsRevision = ref(0)

    const idOf = (node: TreeNode): TreeNodeId => node[idField] as TreeNodeId

    async function fetchLevel(parent: TreeNodeId | null): Promise<TreeNode[]> {
        fetching.set(parent, (fetching.get(parent) ?? 0) + 1)
        try {
            return await loader(parent)
        } finally {
            const left = fetching.get(parent)! - 1
            if (left) fetching.set(parent, left)
            else fetching.delete(parent)
        }
    }

    // A level whose parent the store no longer holds has no view to show in.
    const placeable = (parent: TreeNodeId | null): boolean => parent === null || records.has(parent)

    function place(parent: TreeNodeId | null, nodes: TreeNode[]): void {
        for (const node of nodes) records.set(idOf(node), node)
        levels.set(parent, nodes.map(idOf))
    }

    // Keeps what the root level and the pinned nodes reach, through the loaded
    // levels; every other record goes, and every level under one.
    function collect(): void {
        const held = new Set<TreeNodeId>(pins.keys())
        const queue: (TreeNodeId | null)[] = [null, ...pins.keys()]
        for (let parent = queue.shift(); parent !== undefined; parent = queue.shift()) {
            for (const id of levels.get(parent) ?? []) {
                if (held.has(id)) continue
                held.add(id)
                queue.push(id)
            }
        }
        for (const id of [...records.keys()]) if (!held.has(id)) records.delete(id)
        for (const parent of [...levels.keys()]) if (parent !== null && !held.has(parent)) levels.delete(parent)
    }

    // What the store holds, comparable across a change.
    const held = (): string => JSON.stringify([[...levels], [...records]])

    // Applies what a change fetched, in one step: the gone nodes leave every
    // level and are forgotten, the fetched levels replace the held ones, the
    // fetched pinned nodes theirs — those still placeable, and still pinned —
    // and what nothing reaches goes.
    function apply(parents: (TreeNodeId | null)[], fetched: TreeNode[][], gone: TreeNodeId[], pinned: TreeNode[]): void {
        const before = held()
        const goneIds = new Set(gone)
        for (const id of goneIds) {
            records.delete(id)
            pins.delete(id)
            levels.delete(id)
        }
        for (const [parent, ids] of [...levels]) {
            if (ids.some(id => goneIds.has(id)))
                levels.set(
                    parent,
                    ids.filter(id => !goneIds.has(id))
                )
        }
        parents.forEach((parent, i) => {
            if (placeable(parent)) place(parent, fetched[i])
        })
        for (const node of pinned) if (pins.has(idOf(node))) records.set(idOf(node), node)
        collect()
        if (held() !== before) revision.value++
    }

    const parentsOf = (id: TreeNodeId): (TreeNodeId | null)[] => [...levels].filter(([, ids]) => ids.includes(id)).map(([parent]) => parent)

    return {
        idOf,
        level: parent => levels.get(parent)?.map(id => records.get(id)!),
        node: id => records.get(id),
        parentsOf,
        trunk: id => {
            const trunk: TreeNode[] = []
            for (let at: TreeNodeId | null = id; at !== null; at = parentsOf(at)[0] ?? null) trunk.unshift(records.get(at)!)
            return trunk
        },
        loading: parent => fetching.has(parent),
        get revision() {
            return revision.value
        },
        get rootsRevision() {
            return rootsRevision.value
        },
        async load(parent) {
            if (levels.has(parent)) return
            const nodes = await fetchLevel(parent)
            // A level placed meanwhile — by a refresh, after the change this
            // load may predate — stays.
            if (!levels.has(parent) && placeable(parent)) place(parent, nodes)
        },
        async refresh({ levels: named = [], gone = [] }) {
            const parents = [...new Set(named)].filter(parent => levels.has(parent) || (parent !== null && records.has(parent)))
            const fetched = await Promise.all(parents.map(fetchLevel))
            apply(parents, fetched, gone, [])
            if (named.includes(null)) rootsRevision.value++
        },
        async refreshAll(node) {
            const parents = [...levels.keys()]
            const [fetched, pinned] = await Promise.all([Promise.all(parents.map(fetchLevel)), Promise.all([...pins.keys()].map(node))])
            apply(parents, fetched, [], pinned)
            rootsRevision.value++
        },
        patch(record) {
            const id = record[idField] as TreeNodeId
            const node = records.get(id)
            if (!node) return
            const patched = { ...node, ...record }
            if (JSON.stringify(patched) === JSON.stringify(node)) return
            records.set(id, patched)
            revision.value++
        },
        pin(node) {
            const id = idOf(node)
            records.set(id, node)
            pins.set(id, (pins.get(id) ?? 0) + 1)
        },
        unpin(id) {
            // A pinned node a refresh took as gone has no pin left.
            const count = pins.get(id)
            if (count === undefined) return
            if (count > 1) {
                pins.set(id, count - 1)
                return
            }
            pins.delete(id)
            collect()
        }
    }
}
