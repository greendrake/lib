import { unwrapArguments, validateArguments } from './arguments'
import { ApiError } from './errors'
import type { AuthResolver, CallContext, ClientIpResolver, Codec, HandlerContext, IncomingFrame, IncomingRequest, LocaleResolver, Methods, NonceStore, RpcResponse } from './types'

export interface DispatcherOptions<P> {
    // Absent means the service has no notion of identity: no method it serves
    // may require a principal, and an in-band auth frame answers
    // AUTH_NOT_CONFIGURED.
    auth?: AuthResolver<P>
    // Absent means nonces are carried but not checked — fine for a
    // single-caller service, not for one exposed to retries it cannot afford
    // to apply twice.
    nonces?: NonceStore
    locale?: LocaleResolver
    // How both transports derive a call's address. The socket peer's unless
    // given: a header naming another is believed only where the application
    // says a proxy it trusts sets it (trustProxy).
    clientIp?: ClientIpResolver
    // Where faults go: anything a method fails with but an ApiError, unless its
    // client aborted the call, and anything the token resolver or an in-band
    // auth method fails with, unless its signal had aborted. `method` is null
    // for the WebSocket handshake, which carries no call. console.error unless
    // given.
    onFault?: (method: string | null, error: unknown) => void
}

// The engine both transports share: everything between a parsed envelope and a
// response, and nothing about how either got there.
export interface Dispatcher<P> {
    // Exposed for the in-band auth frame, which a socket answers itself.
    readonly auth: AuthResolver<P> | undefined
    readonly clientIp: ClientIpResolver
    // A fault, as both transports and the dispatcher answer one:
    // INTERNAL_ERROR, and a report to onFault unless `signal`, that of the
    // work that failed, had aborted. A failure then is the abort's — the
    // abandoned I/O reporting it — not a fault of the service.
    fault(method: string | null, error: unknown, signal: AbortSignal): RpcResponse
    // Who calls, by the credential a transport reads itself before there is a
    // call to dispatch: a bearer header, the handshake's query parameter. The
    // principal is null for no credential, for one that names nobody, and on
    // a service with no resolver: an anonymous caller rather than a refused
    // one, since what a method requires of its caller is the method's
    // business. A resolver that fails is a fault, and its answer comes back
    // instead.
    identify(token: string | null, signal: AbortSignal, method: string | null): Promise<{ principal: P | null } | { fault: RpcResponse }>
    dispatch(request: IncomingRequest, context: CallContext<P>): Promise<RpcResponse>
}

// The members an envelope holds as strings, wherever present.
const STRING_MEMBERS = ['method', 'id', 'nonce', 'locale', 'abort'] as const

// What a body or frame holds, or null where it holds no envelope, which both
// transports answer INVALID_JSON: a JSON object whose string members are
// strings, and that names a method or the request it aborts. Text that does
// not decode or parse holds none either.
export const readFrame = (codec: Codec, raw: string): IncomingFrame | null => {
    let value: unknown
    try {
        value = JSON.parse(codec.decode(raw))
    } catch {
        return null
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return null
    }
    const members = value as Record<string, unknown>
    const typed = STRING_MEMBERS.every(key => members[key] === undefined || typeof members[key] === 'string')
    return typed && (members.method !== undefined || members.abort !== undefined) ? (value as IncomingFrame) : null
}

// The rightmost X-Forwarded-For entry — the address the proxy in front of the
// service saw connect to it — or the peer's where there is none. Only for a
// service every request reaches through a proxy that appends to the header:
// anything left of that entry is the client's to write.
export const trustProxy: ClientIpResolver = (request, peer) => request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || peer

// A refusal, as both transports and the dispatcher answer one.
export const failure = (error: string, details?: unknown): RpcResponse => ({
    success: false,
    error,
    error_details: details
})

export const createDispatcher = <P = never>(methods: Methods<P>, options: DispatcherOptions<P> = {}): Dispatcher<P> => {
    const { auth } = options
    if (!auth) {
        const needy = Object.entries(methods)
            .filter(([, def]) => def.auth === 'required')
            .map(([name]) => name)
        if (needy.length) {
            throw new Error(`createDispatcher: ${needy.join(', ')} require a principal, and there is no AuthResolver to name one`)
        }
    }
    const onFault = options.onFault ?? ((method: string | null, error: unknown) => console.error(`[rpc-server] ${method ?? 'WebSocket handshake'}:`, error))
    const fault = (method: string | null, error: unknown, signal: AbortSignal): RpcResponse => {
        if (!signal.aborted) {
            onFault(method, error)
        }
        return failure('INTERNAL_ERROR')
    }
    return {
        auth,
        clientIp: options.clientIp ?? ((_request, peer) => peer),
        fault,
        async identify(token, signal, method) {
            if (!token || !auth) {
                return { principal: null }
            }
            try {
                return { principal: await auth.resolveToken(token, signal) }
            } catch (e) {
                return { fault: fault(method, e, signal) }
            }
        },
        async dispatch(request, context) {
            try {
                // Own properties only: a method named `toString` or
                // `constructor` is not a method this service serves.
                const def = Object.hasOwn(methods, request.method) ? methods[request.method] : undefined
                if (def === undefined) {
                    return failure('UNKNOWN_METHOD')
                }
                if (def.auth === 'required' && context.principal === null) {
                    return failure('AUTH_REQUIRED')
                }
                const admitted = def.access?.(context.principal) ?? true
                if (admitted !== true) {
                    return failure(admitted)
                }
                // Only now is a repeat refused, so a call turned away above
                // leaves its nonce unspent for a retry that may yet succeed.
                if (request.nonce && options.nonces && !(await options.nonces.checkAndSet(request.nonce))) {
                    return failure('DUPLICATE_REQUEST')
                }
                const ctx: HandlerContext<P> = { ...context, locale: options.locale?.(request.locale) ?? '' }
                const args = def.args ? await validateArguments(def.args, unwrapArguments(request.arguments)) : undefined
                return { success: true, data: await def.handler(ctx, args) }
            } catch (e) {
                if (e instanceof ApiError) {
                    return failure(e.code, e.details)
                }
                return fault(request.method, e, context.signal)
            }
        }
    }
}
