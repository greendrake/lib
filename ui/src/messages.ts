import { reactive } from 'vue'

// A package's user-facing strings, overridable in one place: `messages`, read
// reactively, starts as `defaults`; `configure` replaces any of them. Apps with
// i18n call it at boot and again on each locale change.
export const configurableMessages = <M extends Record<string, string>>(defaults: M): { messages: M; configure: (overrides: Partial<M>) => void } => {
    const messages = reactive({ ...defaults }) as M
    return {
        messages,
        configure: overrides => {
            Object.assign(messages, overrides)
        }
    }
}

// Every user-facing string in this package.
const defaults = {
    loading: 'Loading',
    ok: 'OK',
    cancel: 'Cancel',
    close: 'Close',
    clear: 'Clear',
    // {seconds} is replaced with the countdown value at render time.
    retryCountdown: 'Error. Retrying in {seconds}',
    nothingFound: 'Nothing found',
    searchResults: 'Search results',
    search: 'Search',
    create: 'Create',
    refresh: 'Refresh',
    delete: 'Delete',
    deleting: 'Deleting...',
    newTab: 'New tab',
    copied: 'Copied',
    clickToCopy: 'Click to copy',
    invalidEmail: 'Not a valid email address',
    selectOption: 'Select an option',
    // The accessible name of InfoTip's mark; what it explains is the tooltip.
    aboutThis: 'About this',
    // The accessible names of Lightbox's (and so Gallery's) buttons stepping to
    // the previous and the next item.
    previous: 'Previous',
    next: 'Next',
    // The accessible names of ThumbnailGrid's pager controls: its buttons, its
    // slider and its field.
    firstPage: 'First page',
    previousPage: 'Previous page',
    nextPage: 'Next page',
    lastPage: 'Last page',
    page: 'Page',
    goToPage: 'Go to page',
    // The accessible names of ThumbnailGrid's file icons, one per kind of file.
    fileImage: 'Image',
    fileVideo: 'Video',
    fileAudio: 'Audio',
    fileDocument: 'Document',
    fileSpreadsheet: 'Spreadsheet',
    filePresentation: 'Presentation',
    fileArchive: 'Archive',
    fileOther: 'File'
}

export type UiMessages = typeof defaults

export const { messages, configure: configureUiMessages } = configurableMessages(defaults)

// This package's strings, described for an i18n layer that loads translations
// into packages: read from the `ui` section of the app's message catalogue,
// under these keys, with {seconds} left for the countdown to fill.
export const uiStrings = {
    namespace: 'ui',
    messages,
    configure: configureUiMessages,
    named: { seconds: '{seconds}' }
}
