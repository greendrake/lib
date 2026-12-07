import { describe, expect, test } from 'bun:test'
import { verify } from 'node:crypto'
import { ApiResponseError, createAppStoreConnect, includedBy, toManyIds, toOneId, type AppStoreConnect, type ScmGitReference } from '../src/main'
import { recordingFetch } from '@greendrake/util/testing'
import { BETA_DETAIL, NOW, clientOver, collection, jsonOf, key, resource, routed, runBuilds, testerBuilds } from './fake'

const decode = (segment: string): unknown => JSON.parse(Buffer.from(segment, 'base64url').toString())

const EMPTY = () => Response.json(collection([]))

describe('authentication', () => {
    test('signs each request with an ES256 JWT for the key, minted from the clock', async () => {
        const { fetch, requests: sent } = recordingFetch(EMPTY)
        await clientOver(fetch).request('/v1/devices')
        const token = sent[0]?.headers.get('Authorization')?.replace(/^Bearer /, '') ?? ''
        const [header = '', claims = '', signature = ''] = token.split('.')
        expect(decode(header)).toEqual({
            alg: 'ES256',
            kid: 'KEY123',
            typ: 'JWT'
        })
        expect(decode(claims)).toEqual({
            iss: 'issuer-1',
            iat: NOW / 1000,
            exp: NOW / 1000 + 300,
            aud: 'appstoreconnect-v1'
        })
        // IEEE P1363 — the raw r‖s pair JWS wants — and not DER.
        expect(verify('sha256', Buffer.from(`${header}.${claims}`), { key: key.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true)
    })

    test('mints a fresh token per request', async () => {
        let now = NOW
        const { fetch, requests: sent } = recordingFetch(EMPTY)
        const client = createAppStoreConnect(
            {
                issuerId: 'issuer-1',
                keyId: 'KEY123',
                privateKey: key.privateKey
            },
            { fetch, now: () => now }
        )
        await client.request('/v1/devices')
        now += 60_000
        await client.request('/v1/devices')
        const issued = sent.map(s => (decode(s.headers.get('Authorization')?.split('.')[1] ?? '') as { iat: number }).iat)
        expect(issued).toEqual([NOW / 1000, NOW / 1000 + 60])
    })

    test('a key that is not one fails at construction', () => {
        const { fetch } = recordingFetch(EMPTY)
        expect(() =>
            createAppStoreConnect(
                {
                    issuerId: 'i',
                    keyId: 'k',
                    privateKey: 'not a key'
                },
                { fetch, now: () => NOW }
            )
        ).toThrow()
    })
})

const LIMIT = { limit: '200' }

// What every build call asks for besides its own query.
const TESTER_BUILDS = {
    sort: '-uploadedDate',
    include: 'preReleaseVersion,buildBetaDetail,betaBuildLocalizations',
    'limit[betaBuildLocalizations]': '50'
}

const RUNS = { sort: '-number', include: 'sourceBranchOrTag' }

// A write to an endpoint the client lacks.
const ANALYTICS_REQUEST = {
    data: {
        type: 'analyticsReportRequests',
        attributes: { accessType: 'ONGOING' },
        relationships: { app: { data: { type: 'apps', id: 'app1' } } }
    }
}

// Each call's request: method, path, query and JSON body.
const REQUESTS: [string, (client: AppStoreConnect) => Promise<unknown>, string, string, Record<string, string>, unknown][] = [
    ['request', c => c.request('/v1/analyticsReportRequests', { method: 'POST', json: ANALYTICS_REQUEST }), 'POST', '/v1/analyticsReportRequests', {}, ANALYTICS_REQUEST],
    ['list', c => c.list('/v1/analyticsReports/r1/instances', { 'filter[granularity]': 'DAILY' }), 'GET', '/v1/analyticsReports/r1/instances', { ...LIMIT, 'filter[granularity]': 'DAILY' }, null],
    ['list naming its limit', c => c.list('/v1/analyticsReportInstances/i1/segments', { limit: '10' }), 'GET', '/v1/analyticsReportInstances/i1/segments', { limit: '10' }, null],
    ['getOrAbsent', c => c.getOrAbsent('/v1/analyticsReportRequests/q1'), 'GET', '/v1/analyticsReportRequests/q1', {}, null],
    ['findApp', c => c.findApp('com.example.app'), 'GET', '/v1/apps', { ...LIMIT, 'filter[bundleId]': 'com.example.app' }, null],
    [
        'listBundleIds',
        c => c.listBundleIds(),
        'GET',
        '/v1/bundleIds',
        {
            ...LIMIT,
            include: 'bundleIdCapabilities',
            'limit[bundleIdCapabilities]': '50'
        },
        null
    ],
    [
        'listBuilds',
        c => c.listBuilds('app1'),
        'GET',
        '/v1/builds',
        {
            ...LIMIT,
            ...TESTER_BUILDS,
            'filter[app]': 'app1'
        },
        null
    ],
    [
        'listBuilds still on TestFlight',
        c => c.listBuilds('app1', { expired: false }),
        'GET',
        '/v1/builds',
        {
            ...LIMIT,
            ...TESTER_BUILDS,
            'filter[app]': 'app1',
            'filter[expired]': 'false'
        },
        null
    ],
    [
        'listBuilds, the newest few',
        c => c.listBuilds('app1', { count: 3 }),
        'GET',
        '/v1/builds',
        {
            limit: '3',
            ...TESTER_BUILDS,
            'filter[app]': 'app1'
        },
        null
    ],
    ['listBetaGroups', c => c.listBetaGroups('app1'), 'GET', '/v1/betaGroups', { ...LIMIT, 'filter[app]': 'app1' }, null],
    ['listBetaTesters', c => c.listBetaTesters('g1'), 'GET', '/v1/betaGroups/g1/betaTesters', LIMIT, null],
    ['listCertificates', c => c.listCertificates(), 'GET', '/v1/certificates', LIMIT, null],
    ['listDevices', c => c.listDevices(), 'GET', '/v1/devices', LIMIT, null],
    ['listProfiles', c => c.listProfiles(), 'GET', '/v1/profiles', { ...LIMIT, 'fields[profiles]': 'name,profileType,profileState,uuid,expirationDate,profileContent' }, null],
    [
        'createBundleId',
        c => c.createBundleId('com.example.app', 'Example', 'UNIVERSAL'),
        'POST',
        '/v1/bundleIds',
        {},
        {
            data: {
                type: 'bundleIds',
                attributes: {
                    identifier: 'com.example.app',
                    name: 'Example',
                    platform: 'UNIVERSAL'
                }
            }
        }
    ],
    [
        'enableCapability',
        c => c.enableCapability('bid1', 'PUSH_NOTIFICATIONS'),
        'POST',
        '/v1/bundleIdCapabilities',
        {},
        {
            data: {
                type: 'bundleIdCapabilities',
                attributes: { capabilityType: 'PUSH_NOTIFICATIONS' },
                relationships: { bundleId: { data: { type: 'bundleIds', id: 'bid1' } } }
            }
        }
    ],
    [
        'registerDevice',
        c => c.registerDevice('Phone', 'udid1', 'IOS'),
        'POST',
        '/v1/devices',
        {},
        {
            data: {
                type: 'devices',
                attributes: {
                    name: 'Phone',
                    udid: 'udid1',
                    platform: 'IOS'
                }
            }
        }
    ],
    [
        'createProfile with devices',
        c => c.createProfile('Dev', 'IOS_APP_DEVELOPMENT', 'bid1', ['c1'], ['d1', 'd2']),
        'POST',
        '/v1/profiles',
        {},
        {
            data: {
                type: 'profiles',
                attributes: { name: 'Dev', profileType: 'IOS_APP_DEVELOPMENT' },
                relationships: {
                    bundleId: { data: { type: 'bundleIds', id: 'bid1' } },
                    certificates: { data: [{ type: 'certificates', id: 'c1' }] },
                    devices: {
                        data: [
                            { type: 'devices', id: 'd1' },
                            { type: 'devices', id: 'd2' }
                        ]
                    }
                }
            }
        }
    ],
    [
        'createProfile without devices, which a distribution profile takes none of',
        c => c.createProfile('Store', 'IOS_APP_STORE', 'bid1', ['c1'], []),
        'POST',
        '/v1/profiles',
        {},
        {
            data: {
                type: 'profiles',
                attributes: { name: 'Store', profileType: 'IOS_APP_STORE' },
                relationships: { bundleId: { data: { type: 'bundleIds', id: 'bid1' } }, certificates: { data: [{ type: 'certificates', id: 'c1' }] } }
            }
        }
    ],
    ['deleteProfile', c => c.deleteProfile('p1'), 'DELETE', '/v1/profiles/p1', {}, null],
    ['deleteBundleId', c => c.deleteBundleId('bid1'), 'DELETE', '/v1/bundleIds/bid1', {}, null],
    ['createCertificate', c => c.createCertificate('CSR', 'DISTRIBUTION'), 'POST', '/v1/certificates', {}, { data: { type: 'certificates', attributes: { csrContent: 'CSR', certificateType: 'DISTRIBUTION' } } }],
    ['revokeCertificate', c => c.revokeCertificate('c1'), 'DELETE', '/v1/certificates/c1', {}, null],
    [
        'listAppStoreVersions',
        c => c.listAppStoreVersions('app1', 'IOS'),
        'GET',
        '/v1/apps/app1/appStoreVersions',
        {
            ...LIMIT,
            'filter[platform]': 'IOS',
            include: 'build'
        },
        null
    ],
    [
        'listAppStoreVersions of one version string',
        c => c.listAppStoreVersions('app1', 'MAC_OS', '2.0'),
        'GET',
        '/v1/apps/app1/appStoreVersions',
        {
            ...LIMIT,
            'filter[platform]': 'MAC_OS',
            include: 'build',
            'filter[versionString]': '2.0'
        },
        null
    ],
    [
        'createAppStoreVersion',
        c => c.createAppStoreVersion('app1', 'TV_OS', '2.0', 'MANUAL'),
        'POST',
        '/v1/appStoreVersions',
        {},
        {
            data: {
                type: 'appStoreVersions',
                attributes: {
                    platform: 'TV_OS',
                    versionString: '2.0',
                    releaseType: 'MANUAL'
                },
                relationships: { app: { data: { type: 'apps', id: 'app1' } } }
            }
        }
    ],
    [
        'updateReleaseType',
        c => c.updateReleaseType('v1', 'AFTER_APPROVAL'),
        'PATCH',
        '/v1/appStoreVersions/v1',
        {},
        {
            data: {
                type: 'appStoreVersions',
                id: 'v1',
                attributes: { releaseType: 'AFTER_APPROVAL' }
            }
        }
    ],
    ['attachBuild', c => c.attachBuild('v1', 'b1'), 'PATCH', '/v1/appStoreVersions/v1/relationships/build', {}, { data: { type: 'builds', id: 'b1' } }],
    ['listAppInfos', c => c.listAppInfos('app1'), 'GET', '/v1/apps/app1/appInfos', LIMIT, null],
    ['listLocalizations of the app information', c => c.listLocalizations('appInfoLocalizations', 'i1'), 'GET', '/v1/appInfos/i1/appInfoLocalizations', LIMIT, null],
    ['listLocalizations of a version', c => c.listLocalizations('appStoreVersionLocalizations', 'v1'), 'GET', '/v1/appStoreVersions/v1/appStoreVersionLocalizations', LIMIT, null],
    ['listLocalizations of a build', c => c.listLocalizations('betaBuildLocalizations', 'b1'), 'GET', '/v1/builds/b1/betaBuildLocalizations', LIMIT, null],
    [
        'createLocalization of the app information',
        c => c.createLocalization('appInfoLocalizations', 'i1', { locale: 'de-DE', name: 'Beispiel' }),
        'POST',
        '/v1/appInfoLocalizations',
        {},
        {
            data: {
                type: 'appInfoLocalizations',
                attributes: { locale: 'de-DE', name: 'Beispiel' },
                relationships: { appInfo: { data: { type: 'appInfos', id: 'i1' } } }
            }
        }
    ],
    [
        'createLocalization of a version',
        c => c.createLocalization('appStoreVersionLocalizations', 'v1', { locale: 'de-DE', description: 'Beschreibung' }),
        'POST',
        '/v1/appStoreVersionLocalizations',
        {},
        {
            data: {
                type: 'appStoreVersionLocalizations',
                attributes: { locale: 'de-DE', description: 'Beschreibung' },
                relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: 'v1' } } }
            }
        }
    ],
    [
        'createLocalization of a build',
        c => c.createLocalization('betaBuildLocalizations', 'b1', { locale: 'de-DE', whatsNew: 'Bitte testen' }),
        'POST',
        '/v1/betaBuildLocalizations',
        {},
        {
            data: {
                type: 'betaBuildLocalizations',
                attributes: { locale: 'de-DE', whatsNew: 'Bitte testen' },
                relationships: { build: { data: { type: 'builds', id: 'b1' } } }
            }
        }
    ],
    [
        'updateLocalization of a build',
        c => c.updateLocalization('betaBuildLocalizations', 'l3', { whatsNew: 'Try the new build' }),
        'PATCH',
        '/v1/betaBuildLocalizations/l3',
        {},
        {
            data: {
                type: 'betaBuildLocalizations',
                id: 'l3',
                attributes: { whatsNew: 'Try the new build' }
            }
        }
    ],
    ['deleteLocalization of a build', c => c.deleteLocalization('betaBuildLocalizations', 'l3'), 'DELETE', '/v1/betaBuildLocalizations/l3', {}, null],
    [
        'updateLocalization, writing promotional text',
        c => c.updateLocalization('appStoreVersionLocalizations', 'l1', { promotionalText: 'Now with more' }),
        'PATCH',
        '/v1/appStoreVersionLocalizations/l1',
        {},
        {
            data: {
                type: 'appStoreVersionLocalizations',
                id: 'l1',
                attributes: { promotionalText: 'Now with more' }
            }
        }
    ],
    ['deleteLocalization', c => c.deleteLocalization('appInfoLocalizations', 'l2'), 'DELETE', '/v1/appInfoLocalizations/l2', {}, null],
    ['reviewDetail', c => c.reviewDetail('v1'), 'GET', '/v1/appStoreVersions/v1/appStoreReviewDetail', {}, null],
    [
        'listReviewSubmissions',
        c => c.listReviewSubmissions('app1', 'IOS', 'READY_FOR_REVIEW'),
        'GET',
        '/v1/apps/app1/reviewSubmissions',
        {
            ...LIMIT,
            'filter[platform]': 'IOS',
            'filter[state]': 'READY_FOR_REVIEW'
        },
        null
    ],
    [
        'createReviewSubmission',
        c => c.createReviewSubmission('app1', 'VISION_OS'),
        'POST',
        '/v1/reviewSubmissions',
        {},
        {
            data: {
                type: 'reviewSubmissions',
                attributes: { platform: 'VISION_OS' },
                relationships: { app: { data: { type: 'apps', id: 'app1' } } }
            }
        }
    ],
    ['listReviewSubmissionItems', c => c.listReviewSubmissionItems('s1'), 'GET', '/v1/reviewSubmissions/s1/items', { ...LIMIT, include: 'appStoreVersion' }, null],
    [
        'addReviewSubmissionItem',
        c => c.addReviewSubmissionItem('s1', 'v1'),
        'POST',
        '/v1/reviewSubmissionItems',
        {},
        {
            data: {
                type: 'reviewSubmissionItems',
                relationships: { reviewSubmission: { data: { type: 'reviewSubmissions', id: 's1' } }, appStoreVersion: { data: { type: 'appStoreVersions', id: 'v1' } } }
            }
        }
    ],
    [
        'submitReview',
        c => c.submitReview('s1'),
        'PATCH',
        '/v1/reviewSubmissions/s1',
        {},
        {
            data: {
                type: 'reviewSubmissions',
                id: 's1',
                attributes: { submitted: true }
            }
        }
    ],
    ['findCiProduct', c => c.findCiProduct('app1'), 'GET', '/v1/apps/app1/ciProduct', {}, null],
    ['listCiWorkflows', c => c.listCiWorkflows('p1'), 'GET', '/v1/ciProducts/p1/workflows', LIMIT, null],
    ['listCiBuildRuns', c => c.listCiBuildRuns('w1'), 'GET', '/v1/ciWorkflows/w1/buildRuns', { ...LIMIT, ...RUNS }, null],
    ['listCiBuildRuns, the newest few', c => c.listCiBuildRuns('w1', 5), 'GET', '/v1/ciWorkflows/w1/buildRuns', { limit: '5', ...RUNS }, null],
    ['listCiBuildActions', c => c.listCiBuildActions('r1'), 'GET', '/v1/ciBuildRuns/r1/actions', LIMIT, null],
    ['listCiBuildRunBuilds', c => c.listCiBuildRunBuilds('r1'), 'GET', '/v1/ciBuildRuns/r1/builds', LIMIT, null]
]

describe('requests', () => {
    test.each(REQUESTS)('%s', async (_name, call, method, pathname, query, body) => {
        const { fetch, requests: sent } = recordingFetch(EMPTY)
        await call(clientOver(fetch))
        expect(sent).toHaveLength(1)
        const [request] = sent
        const url = new URL(request?.url ?? '')
        expect(request?.method).toBe(method)
        expect(url.origin).toBe('https://api.appstoreconnect.apple.com')
        expect(url.pathname).toBe(pathname)
        expect(Object.fromEntries(url.searchParams)).toEqual(query)
        expect(jsonOf(request)).toEqual(body)
        expect(request?.headers.get('Content-Type')).toBe(body === null ? null : 'application/json')
    })
})

describe('transport', () => {
    test('a collection is followed page by page until there is no next', async () => {
        const next = 'https://api.appstoreconnect.apple.com/v1/analyticsReportRequests/q1/reports?limit=200&include=instances&cursor=Mg'
        const pages = [
            {
                data: [resource('analyticsReports', 'r1', {})],
                included: [resource('analyticsReportInstances', 'i1', { granularity: 'DAILY' })],
                links: { self: 'x', next }
            },
            { data: [resource('analyticsReports', 'r2', {})], links: { self: next } }
        ]
        const { fetch, requests: sent } = recordingFetch(() => Response.json(pages.shift()))
        const { data, included } = await clientOver(fetch).list<unknown, { granularity: string }>('/v1/analyticsReportRequests/q1/reports', { include: 'instances' })
        expect(data.map(r => r.id)).toEqual(['r1', 'r2'])
        expect(included.map(r => r.attributes.granularity)).toEqual(['DAILY'])
        expect(sent.map(s => s.url)).toEqual(['https://api.appstoreconnect.apple.com/v1/analyticsReportRequests/q1/reports?limit=200&include=instances', next])
    })

    test('a count reads one page when that holds it, however many more the answer links to', async () => {
        const { fetch, requests: sent } = recordingFetch(() =>
            Response.json({
                data: [resource('ciBuildRuns', 'r2', {}), resource('ciBuildRuns', 'r1', {})],
                links: { self: 'x', next: 'https://api.appstoreconnect.apple.com/v1/ciWorkflows/w1/buildRuns?limit=2&sort=-number&cursor=Mg' }
            })
        )
        const { data } = await clientOver(fetch).list('/v1/ciWorkflows/w1/buildRuns', { sort: '-number' }, 2)
        expect(data.map(r => r.id)).toEqual(['r2', 'r1'])
        expect(sent.map(s => s.url)).toEqual(['https://api.appstoreconnect.apple.com/v1/ciWorkflows/w1/buildRuns?limit=2&sort=-number'])
    })

    test('a count follows the cursor until it holds that many, and answers exactly those', async () => {
        const next = 'https://api.appstoreconnect.apple.com/v1/ciWorkflows/w1/buildRuns?limit=3&cursor=Mg'
        const pages = [
            { data: [resource('ciBuildRuns', 'r5', {}), resource('ciBuildRuns', 'r4', {})], links: { self: 'x', next } },
            { data: [resource('ciBuildRuns', 'r3', {}), resource('ciBuildRuns', 'r2', {})], links: { self: next, next: `${next}&cursor=NA` } }
        ]
        const { fetch, requests: sent } = recordingFetch(() => Response.json(pages.shift()))
        const { data } = await clientOver(fetch).list('/v1/ciWorkflows/w1/buildRuns', {}, 3)
        expect(data.map(r => r.id)).toEqual(['r5', 'r4', 'r3'])
        expect(sent.map(s => s.url)).toEqual(['https://api.appstoreconnect.apple.com/v1/ciWorkflows/w1/buildRuns?limit=3', next])
    })

    test('a collection is refused a query in its path, before any request', async () => {
        const { fetch, requests: sent } = recordingFetch(EMPTY)
        await expect(clientOver(fetch).list('/v1/analyticsReports/r1/instances?filter[granularity]=DAILY')).rejects.toThrow('list takes its query as params, not in the path: /v1/analyticsReports/r1/instances?filter[granularity]=DAILY')
        expect(sent).toHaveLength(0)
    })

    test.each([
        ['a 404', () => Response.json({ errors: [{ status: '404' }] }, { status: 404 })],
        ['a null data', () => Response.json({ data: null })]
    ])('a resource that may not exist is null for %s', async (_name, answer) => {
        expect(await clientOver(recordingFetch(answer).fetch).getOrAbsent('/v1/appStoreVersions/v1/appStoreReviewDetail')).toBeNull()
    })

    test('any other status of a resource that may not exist is the failure it is', async () => {
        const { fetch } = recordingFetch(() => Response.json({ errors: [{ status: '500' }] }, { status: 500 }))
        await expect(clientOver(fetch).getOrAbsent('/v1/appStoreVersions/v1/appStoreReviewDetail')).rejects.toBeInstanceOf(ApiResponseError)
    })

    test('the relationship readers', () => {
        const one = { data: { type: 'builds', id: 'b1' } }
        const many = {
            data: [
                { type: 'bundleIdCapabilities', id: 'c2' },
                { type: 'bundleIdCapabilities', id: 'c1' }
            ],
            meta: { paging: { limit: 50 } }
        }
        expect(toOneId(one)).toBe('b1')
        expect([toOneId(many), toOneId({ data: null }), toOneId(undefined)]).toEqual([null, null, null])
        expect(toManyIds(many)).toEqual(['c2', 'c1'])
        expect([toManyIds(one), toManyIds(undefined)]).toEqual([[], []])

        // By type as well as id: a companion of another type sharing the id is
        // not the one pointed at.
        const build = resource('builds', 'b1', { version: '7' })
        const byBuild = includedBy<{ version: string }>({ data: [], included: [resource('preReleaseVersions', 'b1', { version: '1.2' }), build] }, 'builds')
        expect(byBuild.one(one)).toEqual(build)
        expect([byBuild.one({ data: null }), byBuild.one(undefined)]).toEqual([null, null])

        const capabilities = [resource('bundleIdCapabilities', 'c1', { capabilityType: 'PUSH_NOTIFICATIONS' }), resource('bundleIdCapabilities', 'c2', { capabilityType: 'ICLOUD' })]
        const byCapability = includedBy<{ capabilityType: string }>({ data: [], included: capabilities }, 'bundleIdCapabilities')
        expect(byCapability.many(many).map(c => c.attributes.capabilityType)).toEqual(['ICLOUD', 'PUSH_NOTIFICATIONS'])
        expect(byCapability.many(undefined)).toEqual([])
    })

    test('a linkage to a companion the page does not include throws', () => {
        const byBuild = includedBy({ data: [], included: [resource('preReleaseVersions', 'b9', {})] }, 'builds')
        expect(() => byBuild.one({ data: { type: 'builds', id: 'b9' } })).toThrow('the page includes no builds b9')
        expect(() => byBuild.many({ data: [{ type: 'builds', id: 'b9' }], meta: { paging: { limit: 50 } } })).toThrow('the page includes no builds b9')
    })

    test('a to-many linkage reaching the limit it reports throws, since more may have been cut', () => {
        const capped = {
            data: [
                { type: 'betaBuildLocalizations', id: 'l1' },
                { type: 'betaBuildLocalizations', id: 'l2' }
            ],
            meta: { paging: { limit: 2 } }
        }
        expect(() => toManyIds(capped)).toThrow('a to-many relationship links 2 companions, its limit, and may have lost more')
    })

    test('a to-many linkage reporting no limit throws, since whether it links them all is unknown', () => {
        expect(() => toManyIds({ data: [{ type: 'betaBuildLocalizations', id: 'l1' }] })).toThrow('a to-many relationship links 1 companions and reports no limit')
    })

    test('an empty to-many linkage links none, whether or not it reports a limit', () => {
        expect([toManyIds({ data: [] }), toManyIds({ data: [], meta: { paging: { limit: 50 } } })]).toEqual([[], []])
    })
})

// What a tester sees of a build, out of what the build calls answer.
const testerView = ({ id, train, betaDetail, whatToTest }: Awaited<ReturnType<AppStoreConnect['listBuilds']>>[number]) => ({
    id,
    train,
    betaDetail,
    whatToTest
})

const TAG: ScmGitReference = {
    name: 'v1.2',
    canonicalName: 'refs/tags/v1.2',
    isDeleted: false,
    kind: 'TAG'
}

// A run, linked to the branch or tag it built where it names one.
const run = (id: string, reference?: string) => resource('ciBuildRuns', id, { number: 12 }, reference === undefined ? undefined : { sourceBranchOrTag: { data: { type: 'scmGitReferences', id: reference } } })

describe('answers', () => {
    test('a build carries its train or null for none, its beta detail, and its What to Test by locale', async () => {
        const { fetch } = routed({
            'GET /v1/builds': testerBuilds(
                {
                    id: 'b2',
                    attributes: { version: '7' },
                    train: '1.2',
                    whatToTest: { 'en-US': 'Try the new build', 'de-DE': null }
                },
                { id: 'b1', attributes: { version: '6' } }
            )
        })
        expect((await clientOver(fetch).listBuilds('app1')).map(testerView)).toEqual([
            {
                id: 'b2',
                train: '1.2',
                betaDetail: BETA_DETAIL,
                whatToTest: { 'en-US': 'Try the new build', 'de-DE': null }
            },
            {
                id: 'b1',
                train: null,
                betaDetail: BETA_DETAIL,
                whatToTest: {}
            }
        ])
    })

    test("a run's builds are read by id from /v1/builds, and answered as an app's are", async () => {
        const uploaded = [
            {
                id: 'b3',
                attributes: { version: '13' },
                train: '1.2',
                whatToTest: { 'en-US': 'Try the new build' }
            },
            {
                id: 'b2',
                attributes: { version: '12' },
                train: '1.2'
            }
        ]
        const { fetch, requests: sent } = routed({
            'GET /v1/ciBuildRuns/r1/builds': runBuilds(...uploaded),
            'GET /v1/builds': testerBuilds(...uploaded)
        })
        expect((await clientOver(fetch).listCiBuildRunBuilds('r1')).map(testerView)).toEqual([
            {
                id: 'b3',
                train: '1.2',
                betaDetail: BETA_DETAIL,
                whatToTest: { 'en-US': 'Try the new build' }
            },
            {
                id: 'b2',
                train: '1.2',
                betaDetail: BETA_DETAIL,
                whatToTest: {}
            }
        ])
        expect(sent.map(s => Object.fromEntries(new URL(s.url).searchParams))).toEqual([
            LIMIT,
            {
                ...LIMIT,
                ...TESTER_BUILDS,
                'filter[id]': 'b3,b2'
            }
        ])
    })

    test('a run that uploaded nothing answers no builds, after one request', async () => {
        const { fetch, requests: sent } = routed({ 'GET /v1/ciBuildRuns/r1/builds': runBuilds() })
        expect(await clientOver(fetch).listCiBuildRunBuilds('r1')).toEqual([])
        expect(sent).toHaveLength(1)
    })

    test('a build the run names while it is still being uploaded, which /v1/builds does not serve yet, is not answered yet', async () => {
        const { fetch, requests: sent } = routed({
            'GET /v1/ciBuildRuns/r1/builds': runBuilds({ id: 'b4', attributes: { version: '14' } }),
            'GET /v1/builds': testerBuilds()
        })
        expect(await clientOver(fetch).listCiBuildRunBuilds('r1')).toEqual([])
        expect(new URL(sent[1]?.url ?? '').searchParams.get('filter[id]')).toBe('b4')
    })

    test('a build answered without its beta detail throws', async () => {
        const { fetch } = routed({ 'GET /v1/builds': collection([resource('builds', 'b1', { version: '6' })]) })
        await expect(clientOver(fetch).listBuilds('app1')).rejects.toThrow('build b1 has no beta detail')
    })

    test('a run carries the branch or tag it built', async () => {
        const { fetch } = routed({ 'GET /v1/ciWorkflows/w1/buildRuns': collection([run('r2', 'g1'), run('r1', 'g1')], [resource('scmGitReferences', 'g1', TAG)]) })
        expect((await clientOver(fetch).listCiBuildRuns('w1')).map(r => [r.id, r.sourceBranchOrTag])).toEqual([
            ['r2', TAG],
            ['r1', TAG]
        ])
    })

    test('one run, answered as a workflow answers its runs', async () => {
        const { fetch, requests: sent } = routed({ 'GET /v1/ciBuildRuns/r1': { data: run('r1', 'g1'), included: [resource('scmGitReferences', 'g1', TAG)] } })
        expect(await clientOver(fetch).ciBuildRun('r1')).toMatchObject({
            id: 'r1',
            attributes: { number: 12 },
            sourceBranchOrTag: TAG
        })
        expect(Object.fromEntries(new URL(sent[0]?.url ?? '').searchParams)).toEqual({ include: 'sourceBranchOrTag' })
    })

    test('a run answered without a branch or tag throws', async () => {
        const { fetch } = routed({ 'GET /v1/ciWorkflows/w1/buildRuns': collection([run('r1')]) })
        await expect(clientOver(fetch).listCiBuildRuns('w1')).rejects.toThrow('run r1 has no source branch or tag')
    })

    test('a version carries the build attached to it, or null for none', async () => {
        const { fetch } = routed({
            'GET /v1/apps/app1/appStoreVersions': collection([resource('appStoreVersions', 'v2', { versionString: '1.1' }, { build: { data: { type: 'builds', id: 'b7' } } }), resource('appStoreVersions', 'v1', { versionString: '1.0' }, { build: { data: null } })], [resource('builds', 'b7', { version: '7' })])
        })
        expect((await clientOver(fetch).listAppStoreVersions('app1', 'IOS')).map(v => [v.id, v.build?.attributes.version ?? null])).toEqual([
            ['v2', '7'],
            ['v1', null]
        ])
    })

    test('a submission item carries the version it holds, or null for another kind of item', async () => {
        const { fetch } = routed({
            'GET /v1/reviewSubmissions/s1/items': collection([resource('reviewSubmissionItems', 'i1', { state: 'READY_FOR_REVIEW' }, { appStoreVersion: { data: { type: 'appStoreVersions', id: 'v1' } } }), resource('reviewSubmissionItems', 'i2', { state: 'READY_FOR_REVIEW' })])
        })
        expect((await clientOver(fetch).listReviewSubmissionItems('s1')).map(i => i.appStoreVersionId)).toEqual(['v1', null])
    })

    test('a write answers the resource it made', async () => {
        const device = resource('devices', 'd1', {
            name: 'Phone',
            udid: 'udid1',
            platform: 'IOS',
            status: 'ENABLED',
            deviceClass: 'IPHONE'
        })
        const { fetch } = recordingFetch(() => Response.json({ data: device }, { status: 201 }))
        expect(await clientOver(fetch).registerDevice('Phone', 'udid1', 'IOS')).toEqual(device)
    })

    test('the app of a bundle id, or null when App Store Connect holds no record', async () => {
        const app = resource('apps', 'app1', {
            name: 'Example',
            bundleId: 'com.example.app',
            sku: 'EXAMPLE1',
            primaryLocale: 'en-US'
        })
        expect(await clientOver(routed({ 'GET /v1/apps': collection([app]) }).fetch).findApp('com.example.app')).toEqual(app)
        expect(await clientOver(routed({ 'GET /v1/apps': collection([]) }).fetch).findApp('com.example.app')).toBeNull()
    })
})

describe('buildFileSizes', () => {
    test("sizes the build's app bundle, not an App Clip it carries", async () => {
        const sizes = [
            {
                deviceModel: 'iPhone17,1',
                osVersion: '26.0',
                downloadBytes: 1,
                installBytes: 2
            }
        ]
        const { fetch, requests: sent } = routed({
            'GET /v1/builds/b1': { data: resource('builds', 'b1', {}), included: [resource('buildBundles', 'clip', { bundleType: 'APP_CLIP' }), resource('buildBundles', 'main', { bundleType: 'APP' })] },
            'GET /v1/buildBundles/main/buildBundleFileSizes': collection([resource('buildBundleFileSizes', 's1', sizes[0])])
        })
        expect(await clientOver(fetch).buildFileSizes('b1')).toEqual(sizes)
        expect(new URL(sent[0]?.url ?? '').searchParams.get('include')).toBe('buildBundles')
    })

    test('errs on a build carrying no app bundle', async () => {
        const { fetch } = routed({ 'GET /v1/builds/b1': { data: resource('builds', 'b1', {}) } })
        await expect(clientOver(fetch).buildFileSizes('b1')).rejects.toThrow('build b1 carries no app bundle')
    })
})

describe('reviewDetail', () => {
    test('answers the detail a version has', async () => {
        const detail = {
            contactEmail: 'a@example.com',
            demoAccountName: 'demo',
            demoAccountRequired: true,
            notes: null
        }
        expect(await clientOver(routed({ 'GET /v1/appStoreVersions/v1/appStoreReviewDetail': { data: resource('appStoreReviewDetails', 'r1', detail) } }).fetch).reviewDetail('v1')).toEqual(detail)
    })
})

describe('failures', () => {
    test("a status throws ApiResponseError carrying Apple's whole answer", async () => {
        const answer = {
            errors: [
                {
                    status: '409',
                    code: 'ENTITY_ERROR',
                    detail: 'An attribute value is not acceptable.'
                }
            ]
        }
        const { fetch } = recordingFetch(() => Response.json(answer, { status: 409 }))
        const error = await clientOver(fetch)
            .request('/v1/bundleIds', { method: 'POST', json: { data: { type: 'bundleIds' } } })
            .catch((e: unknown) => e)
        expect(error).toBeInstanceOf(ApiResponseError)
        expect(error).toMatchObject({
            method: 'POST',
            path: '/v1/bundleIds',
            status: 409,
            body: answer
        })
    })

    test('a fetch that gets no answer rejects the call with its own error, untouched', async () => {
        const unreachable = new TypeError('fetch failed')
        const client = createAppStoreConnect(
            {
                issuerId: 'i',
                keyId: 'k',
                privateKey: key.privateKey
            },
            { fetch: () => Promise.reject(unreachable), now: () => NOW }
        )
        await expect(client.request('/v1/devices')).rejects.toBe(unreachable)
    })
})
