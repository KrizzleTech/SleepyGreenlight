import { lookup } from 'dns/promises'
import net from 'net'

const TIMEOUT = 3000

const pending = new Map<string, Promise<boolean>>()

function connect(host:string):Promise<boolean> {
    return new Promise((resolve) => {
        const socket = net.connect({ host: host, port: 443 })
        const done = (result:boolean) => {
            socket.destroy()
            resolve(result)
        }
        socket.setTimeout(TIMEOUT, () => done(false))
        socket.once('connect', () => done(true))
        socket.once('error', () => done(false))
    })
}

// Checks with a new connection if a host can be reached, answers within TIMEOUT.
// Without a network the name lookup can hang, and Node runs only a few at a time. So a lookup that still runs is shared
// instead of started again, otherwise they would delay the real requests once the network is back.
export function canConnect(host:string):Promise<boolean> {
    let attempt = pending.get(host)
    if(attempt === undefined){
        attempt = lookup(host).then(() => connect(host)).catch(() => false).finally(() => pending.delete(host))
        pending.set(host, attempt)
    }

    return Promise.race([attempt, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), TIMEOUT))])
}
