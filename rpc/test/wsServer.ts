import type { ServerWebSocket } from 'bun'
import { REFUSED_CLOSE_CODE, type RpcRequest } from '../src/main'

// What a socket was opened with: a `refuse` query parameter makes the server
// refuse its client with that code.
interface SocketData {
    refuse: string | null
}

export interface WsServerHarness {
    url: string
    // Sockets the server has opened, refused ones included.
    opened: () => number
    // Credentials the server has been asked to bind, in order.
    authCalls: string[]
    // Push a frame to every connected socket.
    broadcast: (payload: Record<string, unknown>) => void
    // Cut every socket without a close handshake, as a lost link does.
    killAllSockets: () => void
    socketCount: () => number
    // Snapshot of the live sockets, for a test that must keep speaking from
    // the ones it captured after the client has disowned them.
    sockets: () => ServerWebSocket<SocketData>[]
    stop: () => void
}

// Test WS server: responds to frames by id, records auth calls,
// supports push broadcast and server-side socket kills. One per test file —
// each gets its own port, so files neither share state nor race each other's
// teardown.
export const startWsServer = (): WsServerHarness => {
    const sockets = new Set<ServerWebSocket<SocketData>>()
    const authCalls: string[] = []
    let opened = 0
    const server = Bun.serve({
        port: 0,
        fetch(req, srv) {
            if (srv.upgrade(req, { data: { refuse: new URL(req.url).searchParams.get('refuse') } })) return
            return new Response('not ws', { status: 400 })
        },
        websocket: {
            data: {} as SocketData,
            open(ws) {
                opened++
                if (ws.data.refuse) {
                    ws.close(REFUSED_CLOSE_CODE, ws.data.refuse)
                    return
                }
                sockets.add(ws)
            },
            close(ws) {
                sockets.delete(ws)
            },
            message(ws, raw) {
                // A refused client is answered nothing, whatever reaches the
                // server before its close does.
                if (ws.data.refuse) return
                const frame = JSON.parse(String(raw)) as RpcRequest & { id: string }
                const reply = (payload: Record<string, unknown>): void => {
                    ws.send(JSON.stringify({ id: frame.id, ...payload }))
                }
                switch (frame.method) {
                    case 'auth.token': {
                        // A 'bad-' prefixed credential is refused, so a test can
                        // drive the rejected-bind path.
                        const token = frame.arguments![0] as string
                        authCalls.push(token)
                        reply(token.startsWith('bad-') ? { success: false, error: 'UNAUTHENTICATED' } : { success: true, data: { user: 'u1' } })
                        break
                    }
                    case 'auth.logout':
                    case 'ping':
                        reply({ success: true })
                        break
                    case 'add':
                        reply({ success: true, data: (frame.arguments![0] as number) + (frame.arguments![1] as number) })
                        break
                    case 'hang':
                        // never reply — used to test in-flight rejection on close
                        break
                    default:
                        reply({ success: false, error: 'UNKNOWN_METHOD' })
                }
            }
        }
    })

    return {
        url: `ws://localhost:${server.port}/`,
        opened: () => opened,
        authCalls,
        broadcast: payload => sockets.forEach(ws => ws.send(JSON.stringify(payload))),
        killAllSockets: () => sockets.forEach(ws => ws.terminate()),
        socketCount: () => sockets.size,
        sockets: () => [...sockets],
        // Not awaited by callers: with WebSocket close handshakes in flight the
        // stop promise can outlive an afterAll timeout, and the process exits
        // right after anyway.
        stop: () => void server.stop(true)
    }
}

export const nextTick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 20))
