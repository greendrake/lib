// Right-to-left scripts, by ISO 639-1 language subtag. A document's direction
// follows its locale, and `dir` on <html> is what makes a layout's logical
// properties resolve the other way round.
//
// Exported, rather than kept in the code that renders, so that every place that
// sets a page's direction reads the same list. A page may set it more than once
// while it loads: from an inline script before its code runs, and again once
// its translations load.
export const RTL_LANGUAGES: readonly string[] = ['ar', 'fa', 'he', 'ur', 'ps', 'sd', 'ug', 'yi']

export const isRTLLocale = (tag: string): boolean => RTL_LANGUAGES.includes(tag.replace(/-.*/, ''))
