// App Store Connect as the tests stand it in.
import { generateKeyPairSync } from 'node:crypto'
import type { Fetch } from '@greendrake/util'
import { recordingFetch, type RecordedRequest } from '@greendrake/util/testing'
import { createAppStoreConnect, type BuildBetaDetail, type Relationship } from '../src/main'

// Answers by `<method> <pathname>`, each with its JSON; a request nobody
// expected fails the call that made it.
export const routed = (routes: Record<string, unknown>) =>
    recordingFetch(({ method, url }) => {
        const key = `${method} ${new URL(url).pathname}`
        if (!(key in routes)) throw new Error(`unrouted: ${key}`)
        return Response.json(routes[key])
    })

// A request's JSON body, parsed; null when it has none.
export const jsonOf = (request: RecordedRequest | undefined): unknown => (typeof request?.body === 'string' ? JSON.parse(request.body) : null)

export const resource = <A>(type: string, id: string, attributes: A, relationships?: Record<string, Relationship>) => ({
    type,
    id,
    attributes,
    ...(relationships ? { relationships } : {})
})

// A collection response on its last page.
export const collection = (data: unknown[], included: unknown[] = []) => ({
    data,
    included,
    links: { self: 'https://api.appstoreconnect.apple.com/v1/x' }
})

// The beta detail every build of `testerBuilds` carries.
export const BETA_DETAIL: BuildBetaDetail = {
    internalBuildState: 'IN_BETA_TESTING',
    externalBuildState: 'READY_FOR_BETA_SUBMISSION'
}

// A build as the build calls read it: its attributes, the train it was
// uploaded under where it names one, and its What to Test by locale.
interface TesterBuild {
    id: string
    attributes: object
    train?: string
    whatToTest?: Record<string, string | null>
}

// A collection of builds linking each one's companions, and including them.
export const testerBuilds = (...builds: TesterBuild[]) =>
    collection(
        builds.map(({ id, attributes, train, whatToTest = {} }) =>
            resource('builds', id, attributes, {
                ...(train === undefined ? {} : { preReleaseVersion: { data: { type: 'preReleaseVersions', id: `train-${id}` } } }),
                buildBetaDetail: { data: { type: 'buildBetaDetails', id } },
                betaBuildLocalizations: { data: Object.keys(whatToTest).map(locale => ({ type: 'betaBuildLocalizations', id: `${id}-${locale}` })), meta: { paging: { limit: 50 } } }
            })
        ),
        builds.flatMap(({ id, train, whatToTest = {} }) => [...(train === undefined ? [] : [resource('preReleaseVersions', `train-${id}`, { version: train, platform: 'IOS' })]), resource('buildBetaDetails', id, BETA_DETAIL), ...Object.entries(whatToTest).map(([locale, whatsNew]) => resource('betaBuildLocalizations', `${id}-${locale}`, { locale, whatsNew }))])
    )

// A run's builds as `/v1/ciBuildRuns/{id}/builds` answers an `include`: each
// one's companions linked, and none included.
export const runBuilds = (...builds: TesterBuild[]) => ({ ...testerBuilds(...builds), included: [] })

// In whole seconds, as the JWT's claims are.
export const NOW = Date.UTC(2026, 10, 6, 12)

export const key = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })

export const clientOver = (fetch: Fetch) =>
    createAppStoreConnect(
        {
            issuerId: 'issuer-1',
            keyId: 'KEY123',
            privateKey: key.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
        },
        { fetch, now: () => NOW }
    )
