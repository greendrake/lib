import type { Server } from 'bun'
import { identityCodec } from '@greendrake/rpc'
import { bearerToken } from './auth'
import { failure, readFrame, type Dispatcher } from './dispatcher'
import type { Codec, RpcResponse } from './types'

export interface HttpHandlerOptions {
    // Applied to the request body and the response body. Identity by default;
    // a service whose clients obscure or encrypt their payloads supplies the
    // same codec both ends run.
    codec?: Codec
    // The credential a request carries: its bearer token unless given.
    credential?: (request: Request) => string
}

// The address of the socket a request arrived on. Null from Bun for one that
// came over no network socket (a unix one), which has no address to give.
export const peerAddress = <T>(request: Request, server: Server<T>): string => server.requestIP(request)?.address ?? ''

// The single-endpoint HTTP transport: one POST carries one call. Returns the
// handler a `Bun.serve` fetch routes its API path to.
export const httpHandler = <P>(dispatcher: Dispatcher<P>, options: HttpHandlerOptions = {}): (<T>(request: Request, server: Server<T>) => Promise<Response>) => {
    const codec = options.codec ?? identityCodec
    const credential = options.credential ?? bearerToken
    // A codec's output is not JSON any more, and calling it JSON misleads
    // everything that sniffs the body — devtools, proxies, CDNs.
    const contentType = options.codec ? 'text/plain; charset=utf-8' : 'application/json'
    const respond = (response: RpcResponse): Response => new Response(codec.encode(JSON.stringify(response)), { headers: { 'content-type': contentType } })

    return async (request, server) => {
        if (request.method !== 'POST') {
            return new Response(null, { status: 405 })
        }
        // A body that breaks off, its client gone part way, holds no envelope
        // either.
        const frame = await request.text().then(
            raw => readFrame(codec, raw),
            () => null
        )
        // A body asks for something: an abort alone is a socket's frame.
        if (frame === null || frame.method === undefined) {
            return respond(failure('INVALID_JSON'))
        }
        // The signal of the call, and of resolving its credential: never
        // aborted. One request carries one call, so there is no abort frame to
        // name it, and a client disconnecting does not abort it — the call runs
        // to the end, as one on a closing socket does (see websocketHandler).
        // One per request, so what listens on it goes with the call.
        const { signal } = new AbortController()
        const caller = await dispatcher.identify(credential(request), signal, frame.method)
        if ('fault' in caller) {
            return respond(caller.fault)
        }
        // No `type` on an HTTP response: the field exists to tell a WebSocket
        // frame's kind apart, and here there is only one kind.
        return respond(
            await dispatcher.dispatch(frame, {
                principal: caller.principal,
                clientIp: dispatcher.clientIp(request, peerAddress(request, server)),
                signal,
                // One request, one response, and no connection left to push to.
                topics: null
            })
        )
    }
}
