export { createAppStoreConnect, includedBy, toManyIds, toOneId, type AppStoreConnect, type Transport } from './client'
export type { App, AppInfo, AppInfoLocale, AppInfoLocalization, AppInfoRecord, AppInfoState, AppRecord, AppStoreReviewDetail, AppStoreVersion, AppStoreVersionLocalization, AppVersionState, BetaBuildLocalization, BetaGroup, BetaTester, Build, BuildBetaDetail, BuildBundle, BuildBundleFileSize, BuildQuery, BundleId, Capability, Certificate, CiBuildAction, CiBuildRun, CiCommit, CiCompletionStatus, CiExecutionProgress, CiGitUser, CiIssueCounts, CiProduct, CiWorkflow, Credentials, Device, ExternalBetaState, InternalBetaState, Linkage, LocalizationKind, Localizations, Page, Platform, PreReleaseVersion, Profile, Relationship, Resource, ReviewSubmission, ReviewSubmissionItem, ScmGitReference, Single, StorePage, StorePages, VersionLocale } from './types'
// The failure every call throws on a status, what a client is constructed
// with, and what `request` takes, from the copy of @greendrake/util this
// package resolves — so an `instanceof` against this export holds whatever
// copy the consumer has.
export { ApiResponseError, type ApiRequestInit, type ClientOptions, type Fetch } from '@greendrake/util'
