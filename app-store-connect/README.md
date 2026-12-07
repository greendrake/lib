# @greendrake/app-store-connect

The chores around an app release in App Store Connect, as calls that a TypeScript program makes with an API key: signing assets, builds and TestFlight, the store page in each language, the review submission. It also reads Xcode Cloud runs, and what testers see of each build. It is a client for the [App Store Connect API](https://developer.apple.com/documentation/appstoreconnectapi), and it runs on [bun](https://bun.sh).

```sh
bun add @greendrake/app-store-connect
```

## Why

Releasing an app through Apple takes a round of chores in App Store Connect: registering a device and remaking a provisioning profile, watching an uploaded build until testers can have it, editing the store page in each language, submitting a version for review. When Xcode Cloud builds the app, there is also the run to follow to the build it uploads. On the website, all of it is done by hand at every release.

Apple offers the App Store Connect API for all of this. fastlane covers these chores, but it is a Ruby toolchain: a TypeScript program cannot call it as a library. Calling the API with plain `fetch` means getting several details right first: the signed JWT on each request, collections that come in pages, related resources in a flat list. This package is that code, written once, with calls for the chores.

## Trade-offs

- **Part of the API.** The client has calls for what an app release touches, and no more. It has none for screenshots and previews, pricing, in-app purchases, users, or sales and finance reports. Its general calls, `request` and `list`, reach any endpoint that returns JSON. An endpoint that returns something other than JSON cannot go through them. Apple publishes an OpenAPI specification of the whole API, and a client generated from it is the better choice when coverage matters most.
- **It talks to the API and does nothing else.** It generates no signing key, builds nothing, signs no binary and uploads no build. A build reaches App Store Connect by other means, such as Xcode, Transporter or Xcode Cloud. The client reads Xcode Cloud's runs, but starts none. For the whole path from source to store in one tool, fastlane is the better choice.
- **TypeScript source, tested on bun.** The package ships its TypeScript source and no JavaScript. bun runs it as it is. Node does not load TypeScript from `node_modules`, so on Node it needs a bundler or a TypeScript loader. Its tests run on bun only. See [Setup](#setup).

## Overview

- **A client per key.** `createAppStoreConnect` takes the key as a value. Every request carries a JWT of its own, signed in ES256 with the private key from the API key's `.p8` file. So there is no session to hold and nothing to refresh.
- **Whole collections.** The API answers a collection in pages, and a caller that reads the first page and stops loses the rest, without any error. Every collection read here follows Apple's cursor to the last page, unless it is asked for the newest few. Related resources read with `include` are checked too. Where Apple may have left some out, the call throws instead of returning a partial list.
- **Calls for the chores.** App IDs and capabilities, devices, certificates and provisioning profiles, builds and TestFlight, App Store versions, the localizations of a store page and of a build's What to Test, review submissions, and Xcode Cloud's products, workflows and runs.
- **Two combined reads.** `appRecord` and `storePages` each join several calls into one plain record: what App Store Connect holds of an app, and the app's App Store pages with the app-level and version-level text side by side.
- **A way past its own coverage.** The calls are built on three general calls, `request`, `list` and `getOrAbsent`, which sign each request with the key. They are on the client too, so they reach an endpoint the client has no call for.

`fetch` and the clock are arguments. The client reads no file and no environment variable, and a test replaces both arguments with plain functions.

The last section of this README records facts about the API itself that the calls are built around, such as which app information record takes writes.

## Setup

The package **runs on [bun](https://bun.sh)**. Besides [`@greendrake/util`](../util), its only runtime import is `node:crypto`.

TypeScript source ships as it is: `src/main.ts` is the entry, and there is no build step and no `.d.ts`. Your tsconfig type-checks it with your own code. It needs a module resolution that allows extensionless relative imports, such as `"moduleResolution": "bundler"`. It also needs bun's types: `"types": ["bun"]`, from `@types/bun`. The source passes `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride` and `noImplicitReturns`, so your tsconfig may set any of them.

## A client per key

```ts
import { createAppStoreConnect } from '@greendrake/app-store-connect'

const appStore = createAppStoreConnect(
    { issuerId, keyId, privateKey: p8 }, // the .p8 as PEM text, or a KeyObject
    { fetch, now: Date.now }
)

const app = await appStore.findApp('com.example.app')
```

The key is created at **App Store Connect → Users and Access → Integrations → App Store Connect API**. The issuer id is on the same page. Profile creation needs the **Admin** (or Account Holder) role. A PEM is parsed when the client is constructed, so a key that is not one fails there.

Credentials are values, never paths. Nothing is shared between two clients, so hold as many keys in one process as you like. Each request carries a JWT issued at `now()` and valid for five minutes. There is no session and nothing to refresh.

`fetch` is called as `(url, init)` and nothing else of it is used, so a test double is a plain function. `now` is milliseconds, as `Date.now` gives them.

## Failures

When `fetch` rejects, there was no answer at all. The rejection propagates out of every call untouched, so "could not be reached" stays distinguishable from any answer.

A response whose status is not ok throws `ApiResponseError`. It is the `ApiResponseError` of `@greendrake/util`, an `HttpError`. It is re-exported here, so check `instanceof` against this export. It is the class the client throws, even when your own copy of `@greendrake/util` is a different one. The error carries `method`, `path` (with its query), `status` and the whole `body` Apple answered. That body carries Apple's `errors` array, whose `detail` is usually the actionable part.

```ts
import { ApiResponseError } from '@greendrake/app-store-connect'

try {
    await appStore.createBundleId('com.example.app', 'Example', 'UNIVERSAL')
} catch (e) {
    if (e instanceof ApiResponseError && e.status === 409) {
        // e.body.errors
    }
}
```

Each call is one attempt. No call is retried, and nothing paces calls against Apple's rate limit. A `429` is thrown like any other status. Retrying and waiting are left to the caller.

`reviewDetail` returns `null` for a version that has no review detail yet. Apple says so with a 404 or with a null `data`, and both mean the same. `findApp` returns `null` for a bundle id with no app record.

## Calls

Every collection read follows Apple's cursor to the last page, 200 at a time, before it returns. The exception is a call given a `count`: `listBuilds` and `listCiBuildRuns` read newest first, and stop once they hold the newest `count`. `request` makes a single round trip, for when one page is enough. Collection calls return their resources (`{ type, id, attributes }`). `listBundleIds` returns the whole page, with its `included` capabilities. `includedBy(page, 'bundleIdCapabilities').many` finds a bundle id's capabilities by its relationship.

|                                                                                                                                                                                                                               |                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `findApp(bundleId)`                                                                                                                                                                                                           | the app record, or `null`                                                                                                                                     |
| `listBundleIds()`, `createBundleId(identifier, name, platform)`, `deleteBundleId(key)`, `enableCapability(bundleIdKey, type)`                                                                                                 | App IDs and capabilities                                                                                                                                      |
| `listDevices()`, `registerDevice(name, udid, platform)`                                                                                                                                                                       | devices                                                                                                                                                       |
| `listCertificates()`, `createCertificate(csr, type)`, `revokeCertificate(key)`                                                                                                                                                | signing certificates; Apple issues against a CSR, so the private key stays where it was generated                                                             |
| `listProfiles()`, `createProfile(name, type, bundleIdKey, certificateIds, deviceIds)`, `deleteProfile(key)`                                                                                                                   | provisioning profiles, with their content                                                                                                                     |
| `listBuilds(appKey, query?)`                                                                                                                                                                                                  | the app's builds, newest first, each with what testers see of it; see below the table                                                                         |
| `listBetaGroups(appKey)`, `listBetaTesters(groupKey)`                                                                                                                                                                         | TestFlight's groups and their testers                                                                                                                         |
| `buildFileSizes(buildKey)`                                                                                                                                                                                                    | download and install size of the build's app bundle per device model and OS version                                                                           |
| `listAppStoreVersions(appKey, platform, versionString?)`                                                                                                                                                                      | every App Store version on a platform, each with its attached `build` or `null`                                                                               |
| `createAppStoreVersion(appKey, platform, versionString, releaseType)`, `updateReleaseType(versionKey, releaseType)`, `attachBuild(versionKey, buildKey)`                                                                      | a version and its build                                                                                                                                       |
| `listAppInfos(appKey)`                                                                                                                                                                                                        | the app information records                                                                                                                                   |
| `listLocalizations(kind, parentKey)`, `createLocalization(kind, parentKey, attributes)`, `updateLocalization(kind, key, attributes)`, `deleteLocalization(kind, key)`                                                         | the three kinds of localization: a store page's two levels and a build's What to Test; `kind` is a `LocalizationKind`                                         |
| `reviewDetail(versionKey)`                                                                                                                                                                                                    | App Review contact, demo account and notes, or `null`                                                                                                         |
| `listReviewSubmissions(appKey, platform, state)`, `createReviewSubmission(appKey, platform)`, `listReviewSubmissionItems(submissionKey)`, `addReviewSubmissionItem(submissionKey, versionKey)`, `submitReview(submissionKey)` | review submissions; each item names the version it carries (`appStoreVersionId`)                                                                              |
| `findCiProduct(appKey)`                                                                                                                                                                                                       | the app's Xcode Cloud product, or `null`                                                                                                                      |
| `listCiWorkflows(productKey)`                                                                                                                                                                                                 | the product's workflows                                                                                                                                       |
| `listCiBuildRuns(workflowKey, count?)`, `ciBuildRun(runKey)`                                                                                                                                                                  | a workflow's runs, newest first, or only the newest `count`. `ciBuildRun` reads one run. Each run carries the branch or tag it built, as `sourceBranchOrTag`. |
| `listCiBuildActions(runKey)`                                                                                                                                                                                                  | the run's actions, each with its own progress and outcome                                                                                                     |
| `listCiBuildRunBuilds(runKey)`                                                                                                                                                                                                | the builds the run uploaded, as `listBuilds` answers a build                                                                                                  |

An argument named `…Key` (`appKey`, `buildKey`, `versionKey` and so on) takes the `id` of that resource, as the API answers it. A bare `key` takes the `id` of the resource the call acts on. Neither is ever a bundle id such as `com.example.app`, nor the API key.

`listBuilds` returns the app's builds newest first. Each build carries `train`, the marketing version it was uploaded under, or `null` when Apple links none. It also carries `betaDetail`, its `{ internalBuildState, externalBuildState }`, and `whatToTest`, its What to Test text by locale. A build answered without its beta detail throws. `query` is `{ expired?, count? }`. `expired` limits the list to the expired or the unexpired builds. `count` limits it to the newest `count`.

`platform` is a `Platform`: `IOS`, `MAC_OS`, `TV_OS` or `VISION_OS`. States are read from the API's current fields, not from the deprecated `appStoreState`. A version's state is its `appVersionState` (`AppVersionState`). An app information record's state is its `state` (`AppInfoState`). A build's beta detail carries `internalBuildState` (`InternalBetaState`) and `externalBuildState` (`ExternalBetaState`).

Each resource's attributes have a type named after it: `App`, `Build`, `CiBuildRun` and so on, down to `ScmGitReference`. The shapes and enumerations inside them have types too, such as `CiCommit` and `CiCompletionStatus`. A resource is a `Resource<A>`, one answer is a `Single<A>`, and a collection is a `Page<A, I>`. A page's resources carry their `relationships`, each a `Relationship` that links `Linkage`s. `Localizations` maps each `LocalizationKind` to its attributes type. `BuildQuery` is the type of `listBuilds`'s `query`. `appRecord` returns an `AppRecord` (with `AppInfoRecord` and `AppInfoLocale`), and `storePages` returns `StorePages` (with `StorePage` and `VersionLocale`). `createAppStoreConnect` takes `Credentials` and `ClientOptions` and returns an `AppStoreConnect`. The `fetch` in `ClientOptions` is a `Fetch`. `Transport` is the type of the client's three general calls, and `ApiRequestInit` is what `request` takes as `init`.

The types are written by hand, and partly. A resource type lists some of the attributes Apple sends, not all of them. An answer is not validated against its type. Most enumerated arguments, such as a profile type, a certificate type or a capability, are plain strings, so a wrong value is refused by Apple and not by the compiler.

## Combined reads

|                                     |                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `appRecord(bundleId, recentBuilds)` | An `AppRecord`, or `null` when there is no record. `app` is the record: `id`, `name`, `sku`, `primaryLocale`. `appInfos` lists each app information record with its `id`, `state` and `locales`, where each locale has its localization's `id`, `name` and `subtitle`. `builds` lists the newest `recentBuilds` builds, each with `id`, `version`, `uploadedDate`, `processingState`, `expired` and `train`. |
| `storePages(bundleId, platform)`    | A `StorePages`, or `null` when there is no record. `app` is the record's `id` and `primaryLocale`. `pages` lists its App Store pages.                                                                                                                                                                                                                                                                        |

A page is a version, the app information that goes with it, and the localizations of both levels joined by locale. Where a level has no localization for a locale, that level is `null`:

```ts
{
    version: { id, versionString, appVersionState, releaseType, createdDate },
    appInfo: { id, state },
    locales: { 'en-US': { appInfo: { id, name, subtitle } | null, version: { id, description, keywords, promotionalText, whatsNew } | null }, … }
}
```

One page is the version on sale (`READY_FOR_DISTRIBUTION`), if there is one. The other is the newest version, when that is another one, in whatever state: being prepared, rejected, in review, or approved and held for a manual release.

Each page is paired with the app information record in the matching state. The page on sale takes the app information on sale, and the other page takes the app information that is not on sale. When there is not exactly one such record, the call throws an error that names the states it found.

The ids are what the writes take. This example writes promotional text, the one field of a page that changes while it is on sale:

```ts
const english = page.locales['en-US']?.version
if (english) await appStore.updateLocalization('appStoreVersionLocalizations', english.id, { promotionalText: 'Now with more' })
```

## Calling what the client does not cover

The calls above are written over three more general ones. Each takes a path under `https://api.appstoreconnect.apple.com`, never a URL: the client supplies the host. The three are on the client too. So an endpoint the client has no call for takes one call, as long as it returns JSON. That call is signed with the same key and fails in the same ways:

|                                     |                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `request<T>(path, init?)`           | one round trip answering JSON: a `json` in `init` is sent as JSON, an ok answer parsed (`null` when empty)                                                                                                                                                                                                                        |
| `list<A, I>(path, params?, count?)` | Every page of a collection, with the `included` of every page. Given a `count`, it returns only the first `count` resources, in the order `params` sorts them. It reads 200 resources a page, or `count` when that is fewer, unless `params` names a `limit`. The query goes in `params`, and a path that carries one is refused. |
| `getOrAbsent<A>(path)`              | a to-one resource that may not exist: `null` on a 404 and on a null `data`                                                                                                                                                                                                                                                        |

The relationship readers are exported as well. They are the ones the client's own calls join with. `toOneId` and `toManyIds` read the ids that a resource's relationship points at. `includedBy<C>(page, type)` reads a page that a `list` with `include` returned, and returns `{ one, many }`. `one` takes a resource's to-one relationship and returns the included resource of that `type` it points at, or `null` when it points at none. `many` does the same for a to-many relationship and returns an array. `C` is the attributes type of the included resources of that `type`. It cannot be inferred, because a page's `included` mixes every type it asked for. A relationship that points at a resource missing from `included` throws.

Apple caps how many related resources an included to-many relationship links (see [the last section](#what-the-api-does-and-does-not-do)). So `toManyIds` throws when a relationship links as many related resources as the cap it reports, because some may be missing. It also throws when a relationship links some and reports no cap. An empty relationship never throws. `many` reads its ids with `toManyIds`, so it throws in the same cases. A `list` that includes a to-many should ask for the most Apple allows, 50, in its `params`: `'limit[<relationship>]': '50'`.

The example below reads an app's analytics reports, which the client has no call for. A report request goes on generating reports until it is left unread for long enough, and then it stops (`stoppedDueToInactivity`). Only a new request resumes the reports. So the example reads a request that is still running, and makes another only when there is none:

```ts
import type { Single } from '@greendrake/app-store-connect'

interface ReportRequest {
    accessType: 'ONGOING' | 'ONE_TIME_SNAPSHOT'
    stoppedDueToInactivity: boolean
}

const { data: ongoing } = await appStore.list<ReportRequest>(`/v1/apps/${appKey}/analyticsReportRequests`, { 'filter[accessType]': 'ONGOING' })
const requested =
    ongoing.find(request => !request.attributes.stoppedDueToInactivity) ??
    (
        await appStore.request<Single<ReportRequest>>('/v1/analyticsReportRequests', {
            method: 'POST',
            json: { data: { type: 'analyticsReportRequests', attributes: { accessType: 'ONGOING' }, relationships: { app: { data: { type: 'apps', id: appKey } } } } }
        })
    ).data
const { data: reports } = await appStore.list<{ name: string; category: string }>(`/v1/analyticsReportRequests/${requested.id}/reports`, { 'filter[category]': 'APP_USAGE' })
for (const report of reports) {
    const { data: instances } = await appStore.list<{ granularity: string; processingDate: string }>(`/v1/analyticsReports/${report.id}/instances`, { 'filter[granularity]': 'DAILY' })
    for (const instance of instances) {
        const { data: segments } = await appStore.list<{ url: string; checksum: string; sizeInBytes: number }>(`/v1/analyticsReportInstances/${instance.id}/segments`)
        // Each segment's `url` is outside the API's host: fetch it yourself.
    }
}
```

## What the API does and does not do

**App records are read-only.** `/v1/apps` has a GET and no POST. A record is created in App Store Connect (Apps → +), and uploads are refused until it exists.

**A page is localized at two levels.** The app information carries the name, subtitle and privacy URLs. A version carries the description, keywords, promotional text, What's New, and the support and marketing URLs.

**A build's What to Test is localized as well.** Each locale's text is a beta build localization of the build.

**Every localization has the same shape.** Each is listed under its parent, created related to it, and patched and deleted by its own id. `kind` names which: `appInfoLocalizations`, `appStoreVersionLocalizations` or `betaBuildLocalizations`.

**The app information on sale refuses writes.** A live app has one record per state. One is the record on sale (`READY_FOR_DISTRIBUTION`). While a version is not on sale yet, there is also the record that goes with that version. Only that second record takes writes, and only while it is `PREPARE_FOR_SUBMISSION`, `DEVELOPER_REJECTED` or `REJECTED`.

**One open review submission per app and platform.** A second is refused, and an open one is reused. An open one may already hold items of other kinds: an in-app purchase, an app event.

**Profiles are fixed at creation.** There is no PATCH. A device or a certificate is added by deleting the profile and creating it again. An App Store distribution profile takes no devices, and a `devices` relationship on one is refused, not ignored.

**Processed is not installable.** A build's `processingState` says only that Apple finished ingesting it. Its beta detail's `internalBuildState` says whether internal testers can install it (`READY_FOR_BETA_TESTING`, `IN_BETA_TESTING`), or what holds it.

**A run is found among the newest.** A run carries the commit it built (`sourceCommit.commitSha`) and the branch or tag (`sourceBranchOrTag`). A workflow's runs sort by number, but no query filters them by commit or by tag. One commit can be built by a branch run and by a tag run alike, so a caller that pushed a tag matches its run by the tag.

**A run's builds come without their related resources.** `/v1/ciBuildRuns/{id}/builds` honours an `include` only by filling in the relationship ids, and its `included` stays empty. So `listCiBuildRunBuilds` takes the build ids from there and reads the builds themselves from `/v1/builds`. That is one more request whenever the run uploaded a build. The run names a build while it is still being uploaded, before `/v1/builds` serves it. During that time the build is left out of the answer, so a run whose only build is still uploading answers no builds. Poll it until the build appears.

**An included to-many relationship is capped.** A collection that includes a to-many relationship's related resources links at most `limit[<relationship>]` of them per resource, 50 at most, and leaves out the rest without saying so. The relationship's `meta.paging.limit` reports the cap applied. Its `meta.paging.total` cannot be relied on: Apple has answered 0 for relationships that link resources.
