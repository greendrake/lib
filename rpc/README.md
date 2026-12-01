# @greendrake/rpc

A typed client for calling a server's methods from a browser: over HTTP, or over one WebSocket that reconnects by itself and also carries what the server pushes. It speaks one small JSON wire format, which this README defines.

```sh
bun add @greendrake/rpc
```

The one runtime dependency, [`@greendrake/util`](../util) (`NetworkError`, `HttpError`, `Emitter`, `safeFetch`, `randomString`, `randomKey`, `coalesced`), installs with it. The package ships `src/main.ts` as it is, with no compiled output and no `.d.ts`. It is meant for apps written in TypeScript, whose bundler compiles it, as Vite does.

## Why

A web app calls its server all the time. It wants the same things of every call: types at the call site, and a failure it can classify. Many apps also want the server to push changes, over a socket that survives a dropped network.

Built by hand on `fetch` and `WebSocket`, that is a lot of code. `fetch` returns an untyped body, so each call site checks the status, parses the JSON and decides what an error looks like. A browser's `WebSocket` does not reconnect, and it does not match a response to its request. A socket can also die without a close event, and a push sent while it is down never arrives. This package is that code, written once, for one wire format.

## Trade-offs

- **One wire format, and not a standard one.** The client talks only to a server of the format defined below: `@greendrake/rpc-server` on bun, `greendrake.nz/go/rpcserver` in Go, or one written from that section. It cannot call a REST, GraphQL or JSON-RPC API. The format is JSON in text, with one answer per call: there are no binary payloads and no streamed responses.
- **The types are declared, not checked.** The method map is a TypeScript interface that the app writes by hand. Nothing ties it to the server, and nothing validates a response at runtime: a result is cast to its declared type.
- **A call is one attempt.** The client retries nothing and sets no timeout. A call rejects when its connection fails. Otherwise it waits for as long as the server takes. Once the server has refused the client on a WebSocket (see Refused clients), it waits for good. `RpcClient` has no way to cancel a call either: the format's `abort` is sent only by code that builds the request itself. Retrying, waiting for an outage to end and asking the user belong to the layer above.

## Overview

- **Typed calls from one declaration.** The app declares its methods once, as an interface from method name to call signature. `client.call('user.get', id)` then checks its arguments and infers its result. There is no code generation.
- **One client over HTTP or a WebSocket.** `HttpTransport` sends one `POST` per call. `WsTransport` carries every call, and the server's pushes, on one socket.
- **A socket that reconnects by itself.** It reconnects after every close except a refusal of the client, and authenticates again before it reports itself connected. A call that is pending when the socket closes fails at once, unless the close is a refusal. The error says whether the request had already been sent. `probe` finds a socket that died without a close event.
- **Pushes, with a rule for what was missed.** `liveBinding` applies a push to local data or re-reads, and re-reads after a reconnect. `liveDocument` keeps an object in step with a document that the server sends whole and then patches.
- **Failures by kind.** A code the server answered is an `ApiError`. No answer is a `NetworkError`. An answer from something in between, such as a proxy, is an `HttpError`.

The package is framework-free. Loading state, the display of errors and connectivity belong to whatever UI layer is built on it.

## Wire format

This package is the client end of one wire format. This section defines the format for both ends: every server of the format implements it. It is deliberately not JSON-RPC. Both transports carry JSON, with one request envelope and one response envelope.

### Envelopes

```ts
interface RpcRequest {
    method: string
    nonce?: string // dedup key; omitted on nonce-less calls
    locale?: string // the caller's UI language tag, when a provider is configured
    arguments?: unknown[] // omitted when empty
}

interface RpcResponse {
    success: boolean
    data?: unknown // on success
    error?: string // the error code, on failure
    error_details?: unknown // structured payload attached alongside the code
}
```

A request envelope is a JSON object with a string `method`. Its `nonce` and `locale`, where present, are strings too.

Over HTTP one `POST` carries one request, and the body of the answer is the response. Over WebSocket many calls share one socket:

- A request carries a string `id`, and its response comes back as `{ type: 'response', id, ...RpcResponse }`. A frame that is neither a request nor an abort (see Nonces and aborts) is answered `INVALID_JSON`, with no `id`.
- Calls run concurrently, so responses come back in whatever order they finish.
- The server pushes frames nobody asked for: `{ type: 'event', event, data }`, and bare `{ type, data }` for any other `type` but `response`.

### State streams

A state stream is a bare frame type whose `data` is one of two shapes:

- `{ doc }`, the whole document, a JSON object. A server sends it first on each socket that is to keep the document. For a document that every socket keeps, that is as the socket opens. For a document that only a topic's members keep, it is as the socket joins the topic.
- `{ patch }`, an RFC 7386 merge patch over it. Objects merge, `null` removes a member, and anything else replaces, so collections are objects keyed by id.

A document has no `null` members, since a patch could not tell one from a removal. A patch always applies to the document that its own socket was sent.

### Credentials

A credential is a token. Over HTTP and at the WebSocket handshake, a token that names nobody leaves its caller anonymous rather than refused. What an anonymous caller may do is decided by each method's own rule.

- **HTTP:** `Authorization: Bearer <token>`.
- **WebSocket, at the handshake:** the `token` query parameter (`TOKEN_PARAM`). A browser cannot put a header on a WebSocket, and a reconnect carries the URL again, so the socket re-authenticates by itself.
- **WebSocket, in band:** the reserved methods, which the server answers itself.
    - `auth.token` (`AUTH_TOKEN_METHOD`), with `arguments: [token]`, binds the socket to the principal the token names. It answers success, `UNAUTHENTICATED` for a token naming nobody, which leaves the socket bound as it was, `INVALID_ARGUMENT` for anything but one token, or `AUTH_NOT_CONFIGURED` from a server with no notion of identity.
    - `auth.logout` (`AUTH_LOGOUT_METHOD`) unbinds it, and succeeds.

    A call sent after one of these is made as whoever that method left the socket bound to.

A server accepts a browser's socket from its own origin and from the origins it is configured with, and refuses any other at the handshake. HTTP's origin policy is CORS.

### Refused clients

A server may refuse to serve a client at all, such as a client release too old for the server's contract. It judges the client by the HTTP request that carries a call, or by the handshake that opens a socket. The refusal has a code, like any error.

- **HTTP:** the request is answered with the error envelope carrying that code, and nothing runs.
- **WebSocket:** the socket is accepted and closed at once with close code `4000` (`REFUSED_CLOSE_CODE`), the code as the close reason. Nothing sent on it runs. The server accepts the socket rather than refusing the handshake because a browser does not expose a refused handshake's HTTP status: the client would see a failed connection, the same as a network failure.

### Nonces and aborts

A request carrying a `nonce` runs once: a repeat is refused with `DUPLICATE_REQUEST`. The nonce is checked once the method, the principal and its access are settled, so a request refused before then leaves its nonce unused.

Over WebSocket a frame may carry `abort: <nonce>`, the nonce of an earlier request on the same socket. That request is cancelled, and its response is never sent. The abort itself is answered with nothing. It may come alone, `{ abort }`, or on a new request: a search typed on a debounce cancels the previous query and starts the next in one frame.

### Error codes

The codes the protocol answers with itself are `PROTOCOL_CODES` (`ProtocolCode`, the type). A method's own codes are its contract's.

| Code                  | Answers                                                                                                                                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INTERNAL_ERROR`      | a fault serving the call: anything it failed with but a code of the method's own, including a failure to resolve the caller's credential                                                                                                |
| `UNKNOWN_METHOD`      | a method the server does not serve                                                                                                                                                                                                      |
| `INVALID_JSON`        | a body that is no request envelope, or a frame that is neither a request envelope nor an abort                                                                                                                                          |
| `REQUEST_TOO_LARGE`   | an HTTP body over the server's limit                                                                                                                                                                                                    |
| `INVALID_ARGUMENT`    | arguments that do not parse or validate; `error_details`, where present, has an entry per failed field, each naming its `field` (the dotted path as sent, empty for a positional argument) and saying the rest in its validator's terms |
| `AUTH_REQUIRED`       | a method that needs a principal, called without one                                                                                                                                                                                     |
| `UNAUTHENTICATED`     | an `auth.token` whose token names nobody                                                                                                                                                                                                |
| `AUTH_NOT_CONFIGURED` | an `auth.token` to a server with no notion of identity                                                                                                                                                                                  |
| `DUPLICATE_REQUEST`   | a nonce already used                                                                                                                                                                                                                    |
| `WEBSOCKET_REQUIRED`  | a method that needs a socket to push to, called over HTTP                                                                                                                                                                               |

A code ending in `_NOT_FOUND` says the thing a call names does not exist, and the client maps every one to a `NotFoundError`.

### Building and settling

`packRequest(method, args, nonce, locale?)` builds the request. It carries a fresh random `nonce` when `nonce` is true, `arguments` only when there are any, and `locale` only when one is supplied. `settleResponse(response, method)` returns `data` on success, or throws the mapped error (see Errors). In a Vite dev build it also logs a non-success response with `console.warn`.

`settleKickoff(text, method, reissue)` settles a call that was made before any client existed. `text` is the promise of the response text that an inline script in the page fetched before the bundle loaded. The text is settled as `settleResponse` would settle it. When there is no envelope to read (the fetch rejected, or the body does not parse), the call is made again through `reissue`, which is a client's own call. An error that the server answered is thrown.

## Typed method map

Declare the API's methods once, as method name → call signature. Every call site infers its argument and result types from it.

```ts
import { HttpTransport, RpcClient } from '@greendrake/rpc'

interface Methods {
    'user.get': (id: string) => User
    'user.update': (args: { id: string; name: string }) => void
    'search.things': (query: { q: string; limit?: number }) => { data: Thing[]; total: number }
}

const client = new RpcClient<Methods>(new HttpTransport({ url: 'https://api.example.com/v1/api' }))

const user = await client.call('user.get', 'U1') // User
await client.call('user.update', { id: 'U1', name: 'Ann' })
```

`new RpcClient<M>(transport, locale?)` — `locale` is `() => string | undefined`. It is evaluated per call, so a language switch applies from the next call. Its `transport` is the transport it was given. `call(method, ...args)` is the one way to invoke a method, and every request it sends carries a nonce. A method that takes no arguments is called with none, and its request carries no `arguments` field. `Caller<M>` is the type of that `call`. `RpcClient` implements it, and so can a client that wraps one, so it is the type for code that is given either. `MethodMap` and `MethodMapConstraint<M>` are the constraint types, and a plain interface qualifies.

`Transport` is one method, `send(request: RpcRequest): Promise<unknown>`. It resolves to the response's `data`, or rejects with a mapped error. The client takes anything that implements it.

## HTTP transport

```ts
import { HttpTransport } from '@greendrake/rpc'

const transport = new HttpTransport({
    url: 'https://api.example.com/v1/api',
    headers: () => ({ authorization: `Bearer ${session.token}` }),
    requestInit: { keepalive: true }
})
```

`HttpTransportOptions`:

- `url` — POSTed to for every call.
- `headers?: HeadersProvider` — `() => Record<string, string>`, evaluated per request so values that change over time (tokens) are always fresh.
- `codec?: Codec` — applied to the outbound body and the inbound response text (see Codec).
- `requestInit?: Partial<RequestInit>` — merged into every `fetch` call.

A `fetch` rejection (DNS, refused connection, offline, CORS) is thrown as `@greendrake/util`'s `NetworkError`, and so is an answer whose body breaks off. Every server of the format answers an envelope with a 200. A status other than 2xx is therefore the answer of something in between, a proxy's 502 say, and it is thrown as `@greendrake/util`'s `HttpError`. A 2xx answer whose body is not JSON throws the `SyntaxError` of `JSON.parse`.

## WebSocket transport

There are two layers. `WebSocketPipe` manages the connection and carries raw string frames. `WsTransport` implements the wire format over it: requests and responses matched by id, typed push subscriptions, and an authentication step, supplied by the app, that is repeated on every reconnect.

```ts
import { WebSocketPipe, WsTransport, tokenAuth } from '@greendrake/rpc'

interface Pushes {
    'thread.message': { thread_id: string; body: string }
}

const transport = new WsTransport<Pushes>({
    pipe: new WebSocketPipe({ url: 'wss://api.example.com/v1/ws' }),
    auth: tokenAuth
})

const off = transport.onEvent('thread.message', data => {
    // data: Pushes['thread.message']
})
await transport.authenticate(session.token)
```

### WebSocketPipe

`WebSocketPipeOptions`:

- `url`
- `queryAuth?: { param: string; token: string }` — a connection-level credential appended to the URL as a query parameter and resolved by the server at the handshake. Because it is part of the URL, reconnects re-authenticate by themselves. For per-session, in-band auth use `WsTransport`'s `auth` instead.
- `reconnectDelayMs?: (attempt: number) => number` — delay before reconnect attempt N (0-based, reset on a successful open). Default: a constant 3000 ms.

The first attempt starts on `ensureConnected()`, which is also the way to connect eagerly. Every close schedules the next attempt after its delay, until `dispose()`. That includes the close of an attempt that never opened. `ensureConnected()` resolves when the current attempt, or the next one, opens. It rejects with that attempt's `WebSocketClosedError` if the attempt fails. A caller that arrives after a failure awaits the upcoming attempt.

A close with `REFUSED_CLOSE_CODE` is the exception (see Refused clients). The server will not serve this client on any connection, so the pipe makes no further attempt. Nothing is rejected either: `ensureConnected()` never settles from then on, for callers already waiting and for later ones, so they wait as they would through an outage. The pipe emits `refused` with the refusal's code, after `close`. The client's answer to the refusal is up to it — replacing itself with a newer release, typically.

Members:

- `connected` — the socket is `OPEN`.
- `send(raw)` — throws unless open.
- `reconnectNow()` — cuts short the remaining delay of a waiting reconnect and attempts at once. It is for a signal that connectivity is likely back (the `online` event, an app resuming from background). It does nothing unless a reconnect is actually waiting.
- `drop()` — gives up a socket whose peer is gone without a close frame. It emits `close` at once, without waiting for the browser's own CLOSING timeout, so a `WsTransport` over the pipe fails the calls waiting for a response. The next attempt waits out the usual delay; `reconnectNow()` brings it forward. Without a socket it does nothing.
- `dispose()` — closes with code 1000 and stops reconnecting for good. After it, `ensureConnected()` throws.

The pipe is an `Emitter<WebSocketPipeEvents>` from `@greendrake/util`: `on('open')`, `on('close', (error: WebSocketClosedError) => …)`, `on('refused', (code: string) => …)`, `on('message', (raw: string) => …)`; `on` returns the unsubscribe function.

### WsTransport

`WsTransportOptions`: `pipe`, `codec?` (see Codec), `auth?: WsAuthStrategy`. A `WsTransport`'s `pipe` is the pipe it was given.

`WsTransport<PEvents, PData>`: `PEvents` types the `{ type: 'event', event, data }` frames (`onEvent`), and `PData` types the bare `{ type, data }` frames (`onData`). Both default to an empty map, so a push has to be declared before it can be subscribed to. `PushMap` and `PushMapConstraint<P>` are the constraint types.

- `send(request)` — awaits the connection, writes the frame with a generated `id`, and resolves with the `data` of the response that carries that `id`. A call that has been sent and not yet answered when the socket closes rejects with a `WebSocketClosedError` flagged `inFlight`, unless the close is a refusal.
- `onEvent(event, handler)` / `onData(type, handler)` — return the unsubscribe function.
- `authenticate(token)` — records the credential as this transport's identity, and runs `auth.authenticate(send, token)` on the live socket. It resolves once the server has accepted the credential, and rejects with the server's error when it does not accept the credential. The identity is applied again on every reconnect, whether or not an earlier authentication succeeded. A repeat with the credential that the live socket already carries sends no second frame. It settles as the authentication already made on that socket does.
- `deauthenticate()` — forgets the identity and runs `auth.deauthenticate(send)`.
- `connect()` — `pipe.ensureConnected()`.
- `connected` — whether calls can currently succeed: an open socket whose authentication has finished, not merely an open one.
- `onConnectionChange(listener)` — calls `listener` once per underlying transition. The reports are deliberately not deduplicated: consecutive `false` reports are consecutive failed attempts, which is how a consumer tells a brief drop from an outage. It returns the unsubscribe function.
- `onRefused(listener)` — calls `listener` with the code of the server's refusal of this client (see Refused clients). It returns the unsubscribe function. A refusal is reported to `onConnectionChange` as `false`, and `connected` stays false from then on. An anonymous transport may have reported `true` just before, since its socket opened before the close arrived. Nothing rejects: calls already sent, calls made later, `connect()` and `authenticate()` all wait unanswered.
- `probe(method, deadlineMs = 5000)` — a liveness check for a half-open socket (a backgrounded mobile app, an expired NAT mapping). The browser still reports such a socket open, and calls made on it hang. `probe` sends `method`. If nothing at all arrives on the socket before the deadline, it drops the socket and reconnects at once. It resolves `true` when the socket is alive: any answer counts, an error included. It resolves `false` when the socket was dropped or was already down.

`WsAuthStrategy` is `{ authenticate(send, token), deauthenticate(send) }`, with `send: WsSend = (payload: RpcRequest) => Promise<unknown>`. The transport decides only when authentication runs, and the strategy decides what is sent. `tokenAuth` is the wire format's own strategy, over `auth.token` and `auth.logout`. A server that answers other methods is given a strategy that sends those.

## Live bindings

`liveBinding(transport, options)` binds a view, a store or a cache to the pushes that say it changed. It returns the release function. `options` is a `LiveOptions`. `events` maps the names of `{ type: 'event' }` pushes to their handlers. `data` does the same for bare `{ type, data }` pushes, by type. `resync` is the re-read. A handler is a `LiveHandler`, `{ when?, apply? }`.

```ts
import { liveBinding } from '@greendrake/rpc'

const release = liveBinding(transport, {
    events: {
        // Applied to local data: the push holds what changed.
        'thing.changed': { when: data => data.id === shownId, apply: data => Object.assign(shown, data.thing) },
        // No apply: the push is a signal, so it is answered by re-reading.
        'thing.moderated': { when: data => data.id === shownId }
    },
    resync: async () => {
        shown = await readThing(shownId)
    }
})
```

A list panel binds the same way, with an unfiltered handler and its own re-read:

```ts
const release = liveBinding(transport, {
    events: { 'row.changed': {} },
    resync: () => table.refresh()
})
```

The contract:

- **Relevance.** `when` decides whether a push concerns what the binding shows. When it is omitted, every push does.
- **Apply or resync.** `apply` puts what the push carries into the local data, and nothing else happens. Without it the push runs `resync` — so `{}` means "every such push re-reads". A handler with neither `apply` nor a `resync` to fall back on throws at binding time.
- **Reconnect.** `resync` also runs when the socket returns from a drop that happened while the binding existed. A connection has no memory, so what it missed can only be recovered by asking. The first connect after the binding is created is not a return from a drop. A binding without `resync` subscribes to nothing connection-related.
- **Coalescing.** One `resync` runs at a time. Pushes that arrive during a run are answered by a single follow-up run after it, however many there are: they all ask for the same thing. This is `@greendrake/util`'s `coalesced`. A server can use it the same way to build what it pushes.
- **No error policy.** The binding awaits `resync` only to know when the run has ended, and interprets neither outcome: handling the errors of `resync` is its own job. Its read must also not be served by a response cache that the missed pushes would have invalidated. Invalidate the entries the read would hit, then read.
- **Release.** The returned function detaches every subscription and drops any pending follow-up. Calling it twice is harmless.

## State streams

`liveDocument(transport, type, target)` keeps `target` equal to the document that the state stream `type` carries. It returns the release function.

```ts
import { reactive } from 'vue'
import { liveDocument, type StateFrame } from '@greendrake/rpc'

interface Pushes {
    cameras: StateFrame<Record<string, CameraState>>
}

const cameras = reactive<Record<string, CameraState>>({})
liveDocument(transport, 'cameras', cameras)
```

- **Document and patch.** Each `doc` frame replaces `target` whole. The document sent after a reconnect therefore carries the state afresh, including the removals made while the socket was away. Each `patch` frame is merged in place, so a reactive target re-renders only what the patch touches.
- **No resync, for a document every socket keeps.** The server re-sends it on every reconnect, which is the re-read a `liveBinding` would otherwise make.
- **A rejoin, for a document a topic keeps.** The server sends it as the socket joins the topic, and a reconnected socket is in no topic. After a reconnect the client therefore has to join again. Otherwise it holds the state from before the drop, with nothing more coming.
- **Protocol violations throw.** A patch with no document before it on the same socket is one.
- **Typing.** `type` must be a key of the transport's data pushes whose type is `StateFrame<D>`, and `target` is a `D`. `MergePatch<T>` is what a patch over `T` can carry.
- **Any id.** A member may be named for something every object inherits (`__proto__`, `toString`). It lands as the target's own member and reaches no prototype. A member named `__proto__` is defined rather than assigned, and Vue does not track a key of that name. On a reactive target it is therefore held, but it does not re-render.

The server's half is here too, so that both ends agree on what a document is. `documentOf(type, value)` returns `value` as a server sends it: converted to JSON, with its null members dropped. It throws when `value` is not a JSON object. `mergePatchBetween(prev, next)` returns the patch from one document to the next, or `null` when they are equal. `JsonObject` is the type of a document.

## Errors

- `ApiError` — a failure the server answered with. `code` is the response's `error`, and also the `message`. `details` is its `error_details`.
- `NotFoundError` — extends `ApiError`, for every `*_NOT_FOUND` code. `new NotFoundError()` is an app's own not-found (a route that resolved to nothing), and its code is `NOT_FOUND`.
- `WebSocketClosedError` — extends `@greendrake/util`'s `NetworkError`. It carries `code`, `reason` and `wasClean` from the `CloseEvent`. `inFlight` says whether the failed request had already been sent. A request that was never sent is safe to send again. One that was sent may have executed on the server, with only its response lost. `isAbnormal` is true for anything but a clean 1000/1001 close. `asInFlight()` is the same close, as an error flagged `inFlight`.

Both transports share one mapping rule, `makeError(code, details?)`. Any code ending in `_NOT_FOUND` becomes a `NotFoundError`, and every other code an `ApiError`. Each carries `details`. Transport failures are `NetworkError`s: a `fetch` rejection, a body breaking off, a socket closing under a call. One `instanceof NetworkError` check therefore classifies all of them. An HTTP answer that is no envelope is an `HttpError`.

## Response cache

`ResponseCache` is an in-memory TTL cache keyed by scope, method and args. It is only for reads of static data that is the same for everyone, never for per-user data that changes within a session.

```ts
import { ResponseCache } from '@greendrake/rpc'

const cache = new ResponseCache({
    ttl: 300, // seconds, for endpoints listed as `true`
    endpoints: {
        'taxonomy.tree': true,
        'search.things': 60 // per-endpoint TTL in seconds
    }
})

cache.get('taxonomy.tree', [{ taxonomy: 'category' }]) // { hit: boolean; data?: unknown }
cache.set('taxonomy.tree', [{ taxonomy: 'category' }], tree) // no-op for an unlisted method
cache.invalidate('search.things') // every entry for the method
cache.invalidate('search.things', { q: 'x' }) // that args-key only
cache.clear() // everything, e.g. when the session identity changes
```

`new ResponseCache(config, scope?)`: `scope` is `() => string | undefined`, read on every `get` and `set`. It names what changes an answer without being an argument, such as the caller's locale. Answers from different scopes are kept apart. `invalidate` drops the matching entries of every scope.

The cache is a `Map`. It is gone on reload, and it has no size limit. An expired entry is not served, but it stays in memory until it is overwritten, invalidated or cleared.

`ttlFor(method)` returns the seconds for a listed method, and `false` otherwise. `CacheConfig` and `CacheLookup` are the types of the config and of `get`'s result. `RpcClient` holds no cache, and every request it sends carries a nonce. A client that composes a cache builds its requests with `packRequest`, and sends each listed method without a nonce. A nonce marks a call that must run once, and a cached answer is reused by definition.

## Codec

```ts
interface Codec {
    encode(s: string): string
    decode(s: string): string
}
```

Both transports run `encode` over the serialised request and `decode` over the raw response or frame text before parsing. `identityCodec`, the default, passes text through unchanged. Supply a custom codec through the `codec` option of either transport where the messages are obscured or encrypted.
