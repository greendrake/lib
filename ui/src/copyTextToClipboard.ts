// Requires a secure context (https or localhost). Rejects when the document is
// not focused or permission is denied.
export const copyTextToClipboard = (text: string): Promise<void> => navigator.clipboard.writeText(text)
