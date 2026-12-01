import type { Server, WebSocketHandler } from 'bun'
import { AUTH_LOGOUT_METHOD, AUTH_TOKEN_METHOD, TOKEN_PARAM } from '@greendrake/rpc'
import { admitsOrigin, type OriginPolicy } from '@greendrake/util'
import { unwrapArguments } from './arguments'
import { failure, readFrame, type Dispatcher } from './dispatcher'
import { peerAddress } from './http'
import type { Connection, ConnectionData, ConnRegistry } from './registry'
import type { IncomingRequest, RpcResponse } from './types'

export interface WebSocketHandlerOptions<P> {
    // Run once the socket can be written to, after the registry has greeted it
    // with every document.
    onOpen?: (conn: Connection<P>) => void
    // Run when the socket has gone, before it leaves the registry.
    onClose?: (conn: Connection<P>) => void
    // The browser origins a socket is admitted from beside the endpoint's own,
    // which always is. A browser page anywhere can open a socket to any host,
    // so without this any page its user visits could drive the service as
    // them. A client sending no Origin is no browser, and is not asked.
    origins?: OriginPolicy
    // The handshake's query parameter: TOKEN_PARAM unless given.
    tokenParam?: string
    // The methods that bind the socket to a token's principal and unbind it:
    // the wire's reserved ones unless given.
    authFrames?: { token: string; logout: string }
}

export interface RpcWebSocket<P> {
    // Resolves the handshake credential and hands the socket to Bun. Undefined
    // once it has — what a `Bun.serve` fetch answers for an upgraded request —
    // and otherwise the response to answer with: 403 for an origin not
    // admitted, 500 for a fault resolving the credential, 400 for a request
    // Bun would not upgrade.
    upgrade(request: Request, server: Server<ConnectionData<P>>): Promise<Response | undefined>
    // Pass to `Bun.serve`'s `websocket`.
    handlers: WebSocketHandler<ConnectionData<P>>
}

// Whether a browser's handshake comes from a page of the endpoint's own
// origin: the one its Host names, as the browser sent it.
const sameOrigin = (origin: string, request: Request): boolean => URL.canParse(origin) && new URL(origin).host === request.headers.get('host')?.toLowerCase()

// The WebSocket transport: many calls over one socket, correlated by id, plus
// the pushes the server sends unasked. Requests dispatch concurrently — a slow
// one must not hold up the socket — with one exception, below.
export const websocketHandler = <P>(dispatcher: Dispatcher<P>, registry: ConnRegistry<P>, options: WebSocketHandlerOptions<P> = {}): RpcWebSocket<P> => {
    const tokenParam = options.tokenParam ?? TOKEN_PARAM
    const origins = options.origins ?? []

    // A socket that has closed is answered with nothing: Bun would throw
    // writing to it, and work still running when it went finishes after.
    const reply = (conn: Connection<P>, id: string | undefined, response: RpcResponse): void => {
        if (conn.data.controller.signal.aborted) {
            return
        }
        registry.send(conn, {
            type: 'response',
            id,
            ...response
        })
    }

    // Who the connection is from here on: the index follows, and the frame that
    // asked is answered once it does. A socket that closed while its auth frame
    // waited binds as no one: the registry has let it go, and registering it
    // again would keep it there for good.
    const bindAs = (conn: Connection<P>, request: IncomingRequest, principal: P | null): void => {
        if (conn.data.controller.signal.aborted) {
            return
        }
        conn.data.principal = principal
        registry.register(conn)
        reply(conn, request.id, { success: true })
    }

    const authenticate = async (conn: Connection<P>, request: IncomingRequest): Promise<void> => {
        if (!dispatcher.auth) {
            reply(conn, request.id, failure('AUTH_NOT_CONFIGURED'))
            return
        }
        const token = unwrapArguments(request.arguments)
        if (typeof token !== 'string') {
            reply(conn, request.id, failure('INVALID_ARGUMENT'))
            return
        }
        const principal = await dispatcher.auth.resolveToken(token, conn.data.controller.signal)
        if (principal === null) {
            reply(conn, request.id, failure('UNAUTHENTICATED'))
            return
        }
        bindAs(conn, request, principal)
    }

    const logout = (conn: Connection<P>, request: IncomingRequest): void => bindAs(conn, request, null)

    // The frames that change who a connection is, rather than asking it to do
    // something. A Map, so a client naming an inherited property does not
    // reach a function.
    const { token: tokenMethod, logout: logoutMethod } = options.authFrames ?? { token: AUTH_TOKEN_METHOD, logout: AUTH_LOGOUT_METHOD }
    const authFrames = new Map<string, (conn: Connection<P>, request: IncomingRequest) => void | Promise<void>>([
        [tokenMethod, authenticate],
        [logoutMethod, logout]
    ])

    // One call off the socket: run behind the gate, under a signal its caller
    // can abort by nonce, and answered unless that caller has gone or aborted
    // it. The socket closing does not abort it: a call the client sends and
    // then leaves — a reload, the app closed, the network gone — runs to the
    // end. Cut short, a write could stop half done, and the client, gone
    // before any answer, could not tell whether it took effect.
    const call = (conn: Connection<P>, request: IncomingRequest): void => {
        const own = new AbortController()
        const { nonce } = request
        if (nonce) {
            conn.data.abortable.set(nonce, own)
        }
        void conn.data.gate
            .then(() =>
                dispatcher.dispatch(request, {
                    principal: conn.data.principal,
                    clientIp: conn.data.clientIp,
                    signal: own.signal,
                    topics: {
                        join: topic => registry.join(conn, topic),
                        leave: topic => registry.leave(conn, topic)
                    }
                })
            )
            .then(response => {
                if (nonce && conn.data.abortable.get(nonce) === own) {
                    conn.data.abortable.delete(nonce)
                }
                // Aborted, nobody wants the answer.
                if (!own.signal.aborted) {
                    reply(conn, request.id, response)
                }
            })
    }

    return {
        async upgrade(request, server) {
            const origin = request.headers.get('origin')
            if (origin !== null && !sameOrigin(origin, request) && !admitsOrigin(origins, origin)) {
                return new Response(null, { status: 403 })
            }
            const caller = await dispatcher.identify(new URL(request.url).searchParams.get(tokenParam), request.signal, null)
            // The fault is reported; a handshake has no envelope to carry it,
            // and a browser is shown nothing of a failed one anyway.
            if ('fault' in caller) {
                return new Response(null, { status: 500 })
            }
            const data: ConnectionData<P> = {
                principal: caller.principal,
                controller: new AbortController(),
                clientIp: dispatcher.clientIp(request, peerAddress(request, server)),
                gate: Promise.resolve(),
                abortable: new Map()
            }
            return server.upgrade(request, { data }) ? undefined : new Response(null, { status: 400 })
        },
        handlers: {
            // A socket whose client has stopped reading, once its send buffer
            // passes Bun's backpressure limit, is closed rather than having its
            // frames dropped: a frame lost would leave the client silently wrong,
            // and a closed socket reconnects to be greeted afresh.
            closeOnBackpressureLimit: true,
            open(conn) {
                registry.register(conn)
                options.onOpen?.(conn)
            },
            message(conn, raw) {
                const frame = readFrame(registry.codec, String(raw))
                if (frame === null) {
                    reply(conn, undefined, failure('INVALID_JSON'))
                    return
                }
                // First, so a frame that aborts one request and makes the next
                // — a search typed on a debounce — cancels before it starts.
                if (frame.abort !== undefined) {
                    conn.data.abortable.get(frame.abort)?.abort()
                }
                // An abort and nothing else, which is answered with nothing.
                if (frame.method === undefined) {
                    return
                }
                const bind = authFrames.get(frame.method)
                if (!bind) {
                    call(conn, frame)
                    return
                }
                // An auth frame changes who every later call on this socket is
                // made by, so it goes on the gate the calls wait behind: a
                // request sent right after one must not race it and come back
                // AUTH_REQUIRED. The chain is kept fulfilled — a rejected gate
                // would silently strand every frame behind it.
                conn.data.gate = conn.data.gate.then(() => bind(conn, frame)).catch((e: unknown) => reply(conn, frame.id, dispatcher.fault(frame.method, e, conn.data.controller.signal)))
            },
            close(conn) {
                // The calls still running on this socket run to the end and
                // answer no one (see call).
                conn.data.controller.abort()
                options.onClose?.(conn)
                registry.unregister(conn)
            }
        }
    }
}
