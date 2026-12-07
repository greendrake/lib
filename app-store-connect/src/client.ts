// The App Store Connect REST client: one per API key, as many as you like.
//
// Auth is a short-lived JWT signed with the key's .p8 private key — there is no
// refresh and no session, so a token is minted per request and nothing has to
// be held. Apple caps its lifetime at 20 minutes; this asks for far less, since
// each one is used once.
import { createPrivateKey, sign } from 'node:crypto'
import { ApiResponseError, bearerRequest, type ApiRequestInit, type ClientOptions } from '@greendrake/util'
import { readings } from './readings'
import type { App, AppInfo, AppStoreReviewDetail, AppStoreVersion, BetaBuildLocalization, BetaGroup, BetaTester, Build, BuildBetaDetail, BuildBundle, BuildBundleFileSize, BuildQuery, BundleId, Capability, Certificate, CiBuildAction, CiBuildRun, CiProduct, CiWorkflow, Credentials, Device, LocalizationKind, Localizations, Page, Platform, PreReleaseVersion, Profile, Relationship, Resource, ReviewSubmission, ReviewSubmissionItem, ScmGitReference, Single } from './types'

const API = 'https://api.appstoreconnect.apple.com'
const TOKEN_LIFETIME_SECONDS = 300
// The most companions of an included to-many Apple links per resource.
const INCLUDED_LIMIT = '50'

const segment = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url')

// The id a to-one linkage points at, or null when the relationship is empty or
// was not asked for.
export const toOneId = (relationship: Relationship | undefined): string | null => {
    const data = relationship?.data
    return data && !Array.isArray(data) ? data.id : null
}

// The ids a to-many linkage points at — none when the relationship is empty or
// was not asked for. Apple links at most `limit[<relationship>]` of an included
// to-many's companions and leaves out the rest without a word, so a linkage
// that reaches the limit it reports may have lost some, and throws, as does
// one that links any and reports no limit. An empty linkage has lost none,
// whatever it reports.
export const toManyIds = (relationship: Relationship | undefined): string[] => {
    const data = relationship?.data
    if (!Array.isArray(data) || data.length === 0) return []
    const paging = relationship?.meta?.paging
    if (!paging) throw new Error(`a to-many relationship links ${data.length} companions and reports no limit, so whether it links them all is unknown`)
    if (data.length >= paging.limit) throw new Error(`a to-many relationship links ${data.length} companions, its limit, and may have lost more: include it with a higher limit[<relationship>]`)
    return data.map(linkage => linkage.id)
}

// The included companions of one type, looked up by a resource's relationship
// to them. `included` holds every type an `include` asked for in one flat
// list, so the companions' attributes are named here, as `C`, beside the type
// that picks them out. A linkage to a companion the page does not carry
// throws: the answer contradicts itself.
export const includedBy = <C>(page: Page<unknown, unknown>, type: string) => {
    const byId = new Map(page.included.filter(r => r.type === type).map(r => [r.id, r as Resource<C>]))
    const companion = (id: string): Resource<C> => {
        const found = byId.get(id)
        if (!found) throw new Error(`the page includes no ${type} ${id}`)
        return found
    }
    return {
        // The companion a to-one relationship points at, or null when it
        // points at none.
        one: (relationship: Relationship | undefined): Resource<C> | null => {
            const id = toOneId(relationship)
            return id === null ? null : companion(id)
        },
        // The companions a to-many relationship points at, in its order.
        many: (relationship: Relationship | undefined): Resource<C>[] => toManyIds(relationship).map(companion)
    }
}

// A companion the client takes every resource of its kind to carry. An answer
// without it is one the client does not know, and throws.
const present = <C>(companion: C | null, absence: string): C => {
    if (companion === null) throw new Error(absence)
    return companion
}

// One page of a collection as the API answers it: `included` only where
// `include` asked for something, and the cursor to the next page, if any.
type PageAnswer<A, I> = Omit<Page<A, I>, 'included'> & { included?: Resource<I>[]; links: { next?: string } }

// One resource as the API answers it, with the `included` an `include` asked
// for, where there is any.
type SingleAnswer<A, I> = Single<A> & { included?: Resource<I>[] }

// A relationship as the API wants it stated on a write.
const one = (type: string, id: string) => ({ data: { type, id } })
const many = (type: string, ids: string[]) => ({ data: ids.map(id => ({ type, id })) })

// Each kind of localization's parent: the resource type it is listed under and
// the relationship it names that parent by.
const PARENTS: Record<LocalizationKind, { relationship: string; type: string }> = {
    appInfoLocalizations: { relationship: 'appInfo', type: 'appInfos' },
    appStoreVersionLocalizations: { relationship: 'appStoreVersion', type: 'appStoreVersions' },
    betaBuildLocalizations: { relationship: 'build', type: 'builds' }
}

// The relationship naming the branch or tag a run built, which a run is read
// including.
const RUN_SOURCE = 'sourceBranchOrTag'

// A run with the branch or tag it built, read from the page that included it.
// A run answered without one throws.
const sourceOf = (page: Page<CiBuildRun, unknown>) => {
    const reference = includedBy<ScmGitReference>(page, 'scmGitReferences')
    return (run: Page<CiBuildRun>['data'][number]) => ({
        ...run,
        sourceBranchOrTag: present(reference.one(run.relationships?.[RUN_SOURCE]), `run ${run.id} has no source branch or tag`).attributes
    })
}

// The authorised round trips every call is made of, closed over one key and
// one fetch — exposed, so a call the client lacks is made over the same JWT,
// host, paging and absence.
const transport = (credentials: Credentials, options: ClientOptions) => {
    const { issuerId, keyId } = credentials
    // Parsed once, here, so a key that is not one fails at construction rather
    // than at the first call.
    const privateKey = typeof credentials.privateKey === 'string' ? createPrivateKey(credentials.privateKey) : credentials.privateKey

    const mint = (): string => {
        const now = Math.floor(options.now() / 1000)
        const input = `${segment({
            alg: 'ES256',
            kid: keyId,
            typ: 'JWT'
        })}.${segment({
            iss: issuerId,
            iat: now,
            exp: now + TOKEN_LIFETIME_SECONDS,
            aud: 'appstoreconnect-v1'
        })}`
        // JWS wants the raw r‖s pair; the default DER encoding would be refused.
        return `${input}.${sign('sha256', Buffer.from(input), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
    }
    const call = bearerRequest(options.fetch, mint)

    // One round trip to a path under the API's host, answering JSON. A path
    // and never a URL: the host is the client's.
    const request = <T>(path: string, init?: ApiRequestInit): Promise<T> => call<T>(`${API}${path}`, init)

    return {
        request,

        // Every page of a collection, or its first `count` resources. Apple
        // pages them, and a team that had registered a lot of devices would
        // silently lose the tail without following the cursor. 200 a page is
        // the maximum every collection the client's own calls read documents,
        // top-level and related-resource alike; `params` naming a `limit`
        // replaces it. A `count` asks for pages no bigger than itself, and
        // stops following the cursor once it holds that many: the first, in
        // the order `params` sorts them. The `/relationships/…` linkage
        // endpoints are a different kind of resource and are never listed
        // from; companions are reached through `include` instead.
        list: async <A, I = Record<string, unknown>>(path: string, params: Record<string, string> = {}, count = Infinity): Promise<Page<A, I>> => {
            // The query is `params`: one in the path would be run into the
            // `?` that `params` follows, and read by Apple as a value.
            if (path.includes('?')) throw new Error(`list takes its query as params, not in the path: ${path}`)
            const collected: Page<A, I> = { data: [], included: [] }
            let next: string | undefined = `${API}${path}?${new URLSearchParams({ limit: String(Math.min(count, 200)), ...params }).toString()}`
            while (next && collected.data.length < count) {
                const page: PageAnswer<A, I> = await call<PageAnswer<A, I>>(next)
                collected.data.push(...page.data)
                collected.included.push(...(page.included ?? []))
                next = page.links.next
            }
            collected.data.splice(count)
            return collected
        },

        // A to-one related resource that may not exist yet — an App Store
        // version's review detail before anyone has filled it in. Apple
        // answers that with 404, or with a null `data`, and both mean there is
        // none. Decided on the status, and only for the one status that
        // carries that meaning; anything else is the failure it is.
        getOrAbsent: async <A>(path: string): Promise<Resource<A> | null> => {
            try {
                return (await request<{ data: Resource<A> | null }>(path)).data
            } catch (error: unknown) {
                if (error instanceof ApiResponseError && error.status === 404) return null
                throw error
            }
        }
    }
}

export type Transport = ReturnType<typeof transport>

// Every call of the API, over one transport.
const endpoints = ({ request, list, getOrAbsent }: Transport) => {
    // Builds newest first, so a just-finished upload heads the list, each with
    // what a tester sees of it: the marketing-version train it was uploaded
    // under (a build number alone says nothing about which version it belongs
    // to), its beta detail, and its What to Test by locale. `processingState`
    // only says Apple finished ingesting a build; its beta detail says whether
    // anything still stands between it and a tester's device. A build
    // answered without its beta detail throws.
    const testerBuilds = async (path: string, params: Record<string, string> = {}, count?: number) => {
        const page = await list<Build>(
            path,
            {
                ...params,
                sort: '-uploadedDate',
                include: 'preReleaseVersion,buildBetaDetail,betaBuildLocalizations',
                'limit[betaBuildLocalizations]': INCLUDED_LIMIT
            },
            count
        )
        const train = includedBy<PreReleaseVersion>(page, 'preReleaseVersions')
        const betaDetail = includedBy<BuildBetaDetail>(page, 'buildBetaDetails')
        const whatToTest = includedBy<BetaBuildLocalization>(page, 'betaBuildLocalizations')
        return page.data.map(build => ({
            ...build,
            train: train.one(build.relationships?.['preReleaseVersion'])?.attributes.version ?? null,
            betaDetail: present(betaDetail.one(build.relationships?.['buildBetaDetail']), `build ${build.id} has no beta detail`).attributes,
            whatToTest: Object.fromEntries(whatToTest.many(build.relationships?.['betaBuildLocalizations']).map(({ attributes: { locale, whatsNew } }) => [locale, whatsNew]))
        }))
    }

    return {
        // The record of a bundle id's app, or null when there is none. Records
        // are readable but not creatable — /v1/apps has no POST, so one is made
        // in App Store Connect and everything here works against it afterwards.
        findApp: async (bundleId: string): Promise<Resource<App> | null> => (await list<App>('/v1/apps', { 'filter[bundleId]': bundleId })).data[0] ?? null,

        // Capabilities come back with the identifiers rather than one request
        // each: the per-bundle relationship endpoint cannot be paged.
        listBundleIds: () => list<BundleId, Capability>('/v1/bundleIds', { include: 'bundleIdCapabilities', 'limit[bundleIdCapabilities]': INCLUDED_LIMIT }),

        // The app's builds, expired, unexpired or both, and every one of them or
        // the newest `count`.
        listBuilds: (appKey: string, { expired, count }: BuildQuery = {}) => testerBuilds('/v1/builds', { 'filter[app]': appKey, ...(expired === undefined ? {} : { 'filter[expired]': String(expired) }) }, count),

        // The groups a tester has to be *in*. Being an App Store Connect user
        // with access to the app grants no TestFlight build.
        listBetaGroups: async (appKey: string) => (await list<BetaGroup>('/v1/betaGroups', { 'filter[app]': appKey })).data,

        listBetaTesters: async (groupKey: string) => (await list<BetaTester>(`/v1/betaGroups/${groupKey}/betaTesters`)).data,

        listCertificates: async () => (await list<Certificate>('/v1/certificates')).data,

        listDevices: async () => (await list<Device>('/v1/devices')).data,

        // profileContent is the profile itself, base64'd. Naming the fields is
        // what guarantees it arrives: Apple may omit heavy attributes from a
        // collection otherwise.
        listProfiles: async () => (await list<Profile>('/v1/profiles', { 'fields[profiles]': 'name,profileType,profileState,uuid,expirationDate,profileContent' })).data,

        createBundleId: async (identifier: string, name: string, platform: string) =>
            (
                await request<Single<BundleId>>('/v1/bundleIds', {
                    method: 'POST',
                    json: {
                        data: {
                            type: 'bundleIds',
                            attributes: {
                                identifier,
                                name,
                                platform
                            }
                        }
                    }
                })
            ).data,

        enableCapability: async (bundleIdKey: string, capabilityType: string) =>
            (
                await request<Single<Capability>>('/v1/bundleIdCapabilities', {
                    method: 'POST',
                    json: {
                        data: {
                            type: 'bundleIdCapabilities',
                            attributes: { capabilityType },
                            relationships: { bundleId: one('bundleIds', bundleIdKey) }
                        }
                    }
                })
            ).data,

        registerDevice: async (name: string, udid: string, platform: string) =>
            (
                await request<Single<Device>>('/v1/devices', {
                    method: 'POST',
                    json: {
                        data: {
                            type: 'devices',
                            attributes: {
                                name,
                                udid,
                                platform
                            }
                        }
                    }
                })
            ).data,

        createProfile: async (name: string, profileType: string, bundleIdKey: string, certificateIds: string[], deviceIds: string[]) =>
            (
                await request<Single<Profile>>('/v1/profiles', {
                    method: 'POST',
                    json: {
                        data: {
                            type: 'profiles',
                            attributes: { name, profileType },
                            relationships: {
                                bundleId: one('bundleIds', bundleIdKey),
                                certificates: many('certificates', certificateIds),
                                // A distribution profile takes no devices, and the
                                // API refuses the relationship rather than
                                // ignoring it.
                                ...(deviceIds.length ? { devices: many('devices', deviceIds) } : {})
                            }
                        }
                    }
                })
            ).data,

        deleteProfile: (profileKey: string) => request<null>(`/v1/profiles/${profileKey}`, { method: 'DELETE' }),

        deleteBundleId: (bundleIdKey: string) => request<null>(`/v1/bundleIds/${bundleIdKey}`, { method: 'DELETE' }),

        // Apple issues against a certificate request; the private key stays
        // wherever it was generated, which is why a lost one cannot be
        // recovered from the account.
        createCertificate: async (csrContent: string, certificateType: string) => (await request<Single<Certificate>>('/v1/certificates', { method: 'POST', json: { data: { type: 'certificates', attributes: { csrContent, certificateType } } } })).data,

        // Revocation is what Apple calls deleting a certificate: the resource
        // goes, and the identity it names stops being accepted.
        revokeCertificate: (certificateKey: string) => request<null>(`/v1/certificates/${certificateKey}`, { method: 'DELETE' }),

        // Every App Store version of the app on a platform, optionally of one
        // version string only, each with the build attached to it — null until
        // one is. The record carries one per marketing version ever created, in
        // whatever state each reached.
        listAppStoreVersions: async (appKey: string, platform: Platform, versionString?: string) => {
            const page = await list<AppStoreVersion, Build>(`/v1/apps/${appKey}/appStoreVersions`, {
                'filter[platform]': platform,
                include: 'build',
                ...(versionString === undefined ? {} : { 'filter[versionString]': versionString })
            })
            const build = includedBy<Build>(page, 'builds')
            return page.data.map(version => ({ ...version, build: build.one(version.relationships?.['build']) }))
        },

        // What a build costs a device to download and to install, per device
        // model and OS version — App Store Connect's App File Sizes. Those are
        // its app bundle's: an App Clip or a watch app the build carries is
        // sized apart.
        buildFileSizes: async (buildKey: string) => {
            const { included = [] } = await request<SingleAnswer<Build, BuildBundle>>(`/v1/builds/${buildKey}?include=buildBundles`)
            const app = included.find(r => r.type === 'buildBundles' && r.attributes.bundleType === 'APP')
            if (!app) throw new Error(`build ${buildKey} carries no app bundle`)
            return (await list<BuildBundleFileSize>(`/v1/buildBundles/${app.id}/buildBundleFileSizes`)).data.map(r => r.attributes)
        },

        createAppStoreVersion: async (appKey: string, platform: Platform, versionString: string, releaseType: string) =>
            (
                await request<Single<AppStoreVersion>>('/v1/appStoreVersions', {
                    method: 'POST',
                    json: {
                        data: {
                            type: 'appStoreVersions',
                            attributes: {
                                platform,
                                versionString,
                                releaseType
                            },
                            relationships: { app: one('apps', appKey) }
                        }
                    }
                })
            ).data,

        updateReleaseType: async (versionKey: string, releaseType: string) =>
            (
                await request<Single<AppStoreVersion>>(`/v1/appStoreVersions/${versionKey}`, {
                    method: 'PATCH',
                    json: {
                        data: {
                            type: 'appStoreVersions',
                            id: versionKey,
                            attributes: { releaseType }
                        }
                    }
                })
            ).data,

        attachBuild: (versionKey: string, buildKey: string) => request<null>(`/v1/appStoreVersions/${versionKey}/relationships/build`, { method: 'PATCH', json: one('builds', buildKey) }),

        listAppInfos: async (appKey: string) => (await list<AppInfo>(`/v1/apps/${appKey}/appInfos`)).data,

        listLocalizations: async <K extends LocalizationKind>(kind: K, parentKey: string) => (await list<Localizations[K]>(`/v1/${PARENTS[kind].type}/${parentKey}/${kind}`)).data,

        createLocalization: async <K extends LocalizationKind>(kind: K, parentKey: string, attributes: Partial<Localizations[K]> & { locale: string }) =>
            (
                await request<Single<Localizations[K]>>(`/v1/${kind}`, {
                    method: 'POST',
                    json: {
                        data: {
                            type: kind,
                            attributes,
                            relationships: { [PARENTS[kind].relationship]: one(PARENTS[kind].type, parentKey) }
                        }
                    }
                })
            ).data,

        updateLocalization: async <K extends LocalizationKind>(kind: K, localizationKey: string, attributes: Partial<Localizations[K]>) =>
            (
                await request<Single<Localizations[K]>>(`/v1/${kind}/${localizationKey}`, {
                    method: 'PATCH',
                    json: {
                        data: {
                            type: kind,
                            id: localizationKey,
                            attributes
                        }
                    }
                })
            ).data,

        deleteLocalization: (kind: LocalizationKind, localizationKey: string) => request<null>(`/v1/${kind}/${localizationKey}`, { method: 'DELETE' }),

        // The reviewer-facing details of a version, or null when it has none
        // yet.
        reviewDetail: async (versionKey: string): Promise<AppStoreReviewDetail | null> => (await getOrAbsent<AppStoreReviewDetail>(`/v1/appStoreVersions/${versionKey}/appStoreReviewDetail`))?.attributes ?? null,

        // Submissions are per app and platform, and only one may be open at a
        // time; the API refuses a second.
        listReviewSubmissions: async (appKey: string, platform: Platform, state: string) => (await list<ReviewSubmission>(`/v1/apps/${appKey}/reviewSubmissions`, { 'filter[platform]': platform, 'filter[state]': state })).data,

        createReviewSubmission: async (appKey: string, platform: Platform) =>
            (
                await request<Single<ReviewSubmission>>('/v1/reviewSubmissions', {
                    method: 'POST',
                    json: {
                        data: {
                            type: 'reviewSubmissions',
                            attributes: { platform },
                            relationships: { app: one('apps', appKey) }
                        }
                    }
                })
            ).data,

        // Each item with the App Store version it carries, which is what says
        // whether a version is already in an open submission — an open one can
        // hold other kinds of item (an in-app purchase, an app event), and "it
        // has items" says nothing.
        listReviewSubmissionItems: async (submissionKey: string) =>
            (await list<ReviewSubmissionItem>(`/v1/reviewSubmissions/${submissionKey}/items`, { include: 'appStoreVersion' })).data.map(item => ({
                ...item,
                appStoreVersionId: toOneId(item.relationships?.['appStoreVersion'])
            })),

        addReviewSubmissionItem: (submissionKey: string, versionKey: string) =>
            request<unknown>('/v1/reviewSubmissionItems', {
                method: 'POST',
                json: {
                    data: {
                        type: 'reviewSubmissionItems',
                        relationships: { reviewSubmission: one('reviewSubmissions', submissionKey), appStoreVersion: one('appStoreVersions', versionKey) }
                    }
                }
            }),

        submitReview: async (submissionKey: string) =>
            (
                await request<Single<ReviewSubmission>>(`/v1/reviewSubmissions/${submissionKey}`, {
                    method: 'PATCH',
                    json: {
                        data: {
                            type: 'reviewSubmissions',
                            id: submissionKey,
                            attributes: { submitted: true }
                        }
                    }
                })
            ).data,

        // The app's Xcode Cloud product, or null when it has none.
        findCiProduct: (appKey: string) => getOrAbsent<CiProduct>(`/v1/apps/${appKey}/ciProduct`),

        listCiWorkflows: async (productKey: string) => (await list<CiWorkflow>(`/v1/ciProducts/${productKey}/workflows`)).data,

        // A workflow's runs newest first, every one of them or the newest
        // `count`, each with the branch or tag it built. No query filters runs
        // by commit or by tag, so the run of a push is found among the newest.
        listCiBuildRuns: async (workflowKey: string, count?: number) => {
            const page = await list<CiBuildRun>(`/v1/ciWorkflows/${workflowKey}/buildRuns`, { sort: '-number', include: RUN_SOURCE }, count)
            return page.data.map(sourceOf(page))
        },

        // One run, as listCiBuildRuns answers a run.
        ciBuildRun: async (runKey: string) => {
            const { data, included = [] } = await request<SingleAnswer<CiBuildRun, ScmGitReference>>(`/v1/ciBuildRuns/${runKey}?include=${RUN_SOURCE}`)
            return sourceOf({ data: [data], included })(data)
        },

        // Each action with its own progress and outcome: which of a failed run's
        // actions failed.
        listCiBuildActions: async (runKey: string) => (await list<CiBuildAction>(`/v1/ciBuildRuns/${runKey}/actions`)).data,

        // The builds a run uploaded, as listBuilds answers a build. The run's
        // own path names them, but answers an `include` with each build's
        // relationship ids and none of the resources they point at, so the
        // builds are read again from /v1/builds by id. A build of the run
        // that /v1/builds leaves out throws.
        listCiBuildRunBuilds: async (runKey: string) => {
            const ids = (await list<Build>(`/v1/ciBuildRuns/${runKey}/builds`)).data.map(build => build.id)
            if (ids.length === 0) return []
            const builds = await testerBuilds('/v1/builds', { 'filter[id]': ids.join(',') })
            const missing = ids.filter(id => !builds.some(build => build.id === id))
            if (missing.length) throw new Error(`/v1/builds answers no build ${missing.join(', ')} of run ${runKey}`)
            return builds
        }
    }
}

export type Endpoints = ReturnType<typeof endpoints>

// A client for one API key: its transport, every call of the API over it, and
// the readings composed from them.
export const createAppStoreConnect = (credentials: Credentials, options: ClientOptions) => {
    const api = transport(credentials, options)
    const calls = endpoints(api)
    return {
        ...api,
        ...calls,
        ...readings(calls)
    }
}

export type AppStoreConnect = ReturnType<typeof createAppStoreConnect>
