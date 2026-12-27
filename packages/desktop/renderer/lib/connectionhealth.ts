// xbox-xcloud-player only reports the state of its data channels. A connection that dies without closing them, for example
// during sleep, goes unnoticed. These helpers look at the peer connection itself.

const HEALTH_CHECK_TIME = 3000
// 'disconnected' can recover by itself, 'failed' can not
const DISCONNECTED_TIMEOUT = 10*1000

function getBytesReceived(client:RTCPeerConnection):Promise<number> {
    return client.getStats().then((stats) => {
        let bytes = 0
        stats.forEach((report) => {
            if(report.type === 'inbound-rtp'){
                bytes += report.bytesReceived || 0
            }
        })
        return bytes
    })
}

// Resolves to true if media is still coming in.
export function isReceiving(client:RTCPeerConnection|undefined):Promise<boolean> {
    if(client === undefined || client.connectionState === 'closed' || client.connectionState === 'failed'){
        return Promise.resolve(false)
    }

    return getBytesReceived(client).then((before) => {
        return new Promise<boolean>((resolve, reject) => {
            setTimeout(() => {
                getBytesReceived(client).then((after) => resolve(after > before)).catch(reject)
            }, HEALTH_CHECK_TIME)
        })
    })
}

// Calls onLost when the connection failed. Returns a function that stops watching.
export function watchConnection(client:RTCPeerConnection, onLost:() => void):() => void {
    let timer:ReturnType<typeof setTimeout>|undefined

    const listener = () => {
        console.log('[connectionhealth] Peer connection state:', client.connectionState)
        clearTimeout(timer)

        if(client.connectionState === 'failed'){
            onLost()
        } else if(client.connectionState === 'disconnected'){
            timer = setTimeout(onLost, DISCONNECTED_TIMEOUT)
        }
    }
    client.addEventListener('connectionstatechange', listener)

    return () => {
        clearTimeout(timer)
        client.removeEventListener('connectionstatechange', listener)
    }
}
