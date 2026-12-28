// Run with: node --test tests/streamrecovery.test.ts (Node 22.18 or newer)
import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore Node needs the file extension
import StreamRecovery, { ATTEMPT_TIMEOUT, CLOSE_GRACE, MAX_ATTEMPTS, NETWORK_TIMEOUT } from '../renderer/lib/streamrecovery.ts'

let now = 0
let calls:string[] = []
let online = true
// What a real connection attempt finds. 'online' is only what the system reports, which can be wrong just after a wake.
let reachable = true
let runs:number[] = []

beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout'] })
    now = 1000000
    mock.method(Date, 'now', () => now)
    mock.method(console, 'log', () => undefined)
    calls = []
    runs = []
    online = true
    reachable = true
})
afterEach(() => {
    mock.timers.reset()
    mock.restoreAll()
})

const flush = async () => {
    for(let i = 0; i < 20; i++){
        await Promise.resolve()
    }
}
// Time passes while awake: the clock and the timers move together
const pass = async (ms:number) => {
    for(let left = ms; left > 0; left -= 100){
        now += Math.min(100, left)
        mock.timers.tick(Math.min(100, left))
        await flush()
    }
}
// During sleep only the clock moves
const sleep = (ms:number) => {
    now += ms
}

function create(isEnabled = true, stopSession = (id:string) => Promise.resolve()):StreamRecovery {
    return new StreamRecovery({
        showConnecting: (attempt) => calls.push('connecting '+attempt),
        startStream: (run, attempt) => {
            runs.push(run)
            calls.push('start '+attempt)
        },
        stopSession: (id) => {
            calls.push('stop '+id)
            return stopSession(id)
        },
        leave: (error) => calls.push(error === undefined ? 'leave' : 'leave with error'),
        isOnline: () => online,
        isReachable: () => Promise.resolve(reachable),
        waitingForNetwork: () => calls.push('waiting'),
    }, isEnabled)
}
function createStreaming(alive = true){
    const recovery = create()
    recovery.sessionStarted(0, 'first')
    recovery.connected(0, () => Promise.resolve(alive))
    return recovery
}

test('short sleep: closed just before suspend, reconnects after wake', async () => {
    const recovery = createStreaming()
    recovery.connectionClosed(0)
    assert.deepEqual(calls, ['connecting 0'])
    await pass(300)
    online = false
    sleep(170*1000)
    recovery.woke()
    await pass(1400)
    assert.ok(! calls.some((call) => call.startsWith('start')), 'must wait for the network')
    online = true
    await pass(600)
    assert.deepEqual(calls, ['connecting 0', 'connecting 1', 'waiting', 'stop first', 'start 1'])
})

test('short sleep without any wake signal still reconnects', async () => {
    const recovery = createStreaming()
    recovery.connectionClosed(0)
    await pass(300)
    sleep(170*1000)
    await pass(CLOSE_GRACE)
    assert.deepEqual(calls, ['connecting 0', 'connecting 1', 'stop first', 'start 1'])
})

test('long sleep: never closed, but no media after wake', async () => {
    const recovery = createStreaming(false)
    sleep(36*3600*1000)
    recovery.woke()
    await pass(200)
    assert.deepEqual(calls, ['connecting 1', 'stop first', 'start 1'])
})

test('a wake signal does not disturb a stream that still works', async () => {
    const recovery = createStreaming(true)
    recovery.woke()
    await pass(10*1000)
    assert.deepEqual(calls, [])
})

test('Wi-Fi loss reconnects when the network is back', async () => {
    const recovery = createStreaming()
    online = false
    recovery.connectionClosed(0)
    recovery.networkLost()
    await pass(20*1000)
    assert.deepEqual(calls, ['connecting 0', 'connecting 1', 'waiting'])
    online = true
    await pass(600)
    assert.deepEqual(calls.slice(3), ['stop first', 'start 1'])
})

test('a failed peer connection reconnects', async () => {
    const recovery = createStreaming()
    recovery.connectionLost(0)
    await pass(100)
    assert.deepEqual(calls, ['connecting 1', 'stop first', 'start 1'])
})

test('disconnect by the user leaves and never reconnects', async () => {
    const recovery = createStreaming()
    recovery.userLeaving()
    recovery.connectionClosed(0)
    recovery.connectionLost(0)
    sleep(60*1000)
    recovery.woke()
    await pass(60*1000)
    assert.deepEqual(calls, ['leave'])
})

test('stream ended by the console leaves', async () => {
    createStreaming().connectionClosed(0)
    await pass(60*1000)
    assert.deepEqual(calls, ['connecting 0', 'leave'])
})

test('disabled (xCloud): behaves as before', async () => {
    const recovery = create(false)
    recovery.connected(0)
    recovery.woke()
    recovery.connectionLost(0)
    await pass(1000)
    assert.deepEqual(calls, [])
    recovery.connectionClosed(0)
    assert.deepEqual(calls, ['leave'])
})

test('errors of the first start are left to the page', () => {
    assert.equal(create().startFailed(0, 'error'), false)
})

test('gives up after the maximum number of attempts', async () => {
    const recovery = createStreaming()
    recovery.connectionLost(0)
    for(let i = 0; i < MAX_ATTEMPTS; i++){
        await pass(16*1000)
        assert.equal(runs.length, i + 1)
        assert.equal(recovery.startFailed(runs[i], 'error'), true)
    }
    await pass(5*60*1000)
    assert.equal(runs.length, MAX_ATTEMPTS)
    assert.equal(calls.filter((call) => call.startsWith('leave')).length, 1)
    assert.equal(calls.at(-1), 'leave with error')
})

test('an attempt that hangs is replaced', async () => {
    const recovery = createStreaming()
    recovery.connectionLost(0)
    await pass(100)
    recovery.sessionStarted(runs[0], 'second')
    await pass(ATTEMPT_TIMEOUT + 3000)
    assert.deepEqual(calls.slice(3), ['connecting 2', 'stop second', 'start 2'])
})

test('gives up when the network does not come back', async () => {
    const recovery = createStreaming()
    online = false
    recovery.connectionLost(0)
    await pass(NETWORK_TIMEOUT + 2000)
    assert.deepEqual(calls, ['connecting 1', 'waiting', 'leave with error'])
})

test('attempts are counted again after a successful reconnect', async () => {
    const recovery = createStreaming()
    recovery.connectionLost(0)
    await pass(100)
    recovery.connected(runs[0], () => Promise.resolve(true))
    recovery.connectionLost(runs[0])
    assert.equal(calls.at(-1), 'connecting 1')
})

test('cancel stops everything, also a session that arrives later', async () => {
    const recovery = createStreaming()
    recovery.connectionLost(0)
    await pass(100)
    recovery.dispose()
    recovery.sessionStarted(runs[0], 'late')
    recovery.woke()
    await pass(5*60*1000)
    assert.deepEqual(calls, ['connecting 1', 'stop first', 'start 1', 'stop late'])
})

test('events of a replaced stream are ignored', async () => {
    const recovery = createStreaming()
    recovery.connectionLost(0)
    await pass(100)
    recovery.connectionClosed(0)
    recovery.connectionLost(0)
    recovery.connected(0)
    await pass(5000)
    assert.deepEqual(calls, ['connecting 1', 'stop first', 'start 1'])
})

test('a stop request that fails or hangs does not block the reconnect', async () => {
    for(const stop of [() => Promise.reject(new Error('gone')), () => new Promise<void>(() => undefined)]){
        calls = []
        const recovery = create(true, stop)
        recovery.sessionStarted(0, 'first')
        recovery.connected(0)
        recovery.connectionLost(0)
        await pass(6000)
        assert.deepEqual(calls, ['connecting 1', 'stop first', 'start 1'])
    }
})

test('sleeping again while reconnecting starts over', async () => {
    const recovery = createStreaming()
    recovery.connectionLost(0)
    await pass(100)
    sleep(60*1000)
    recovery.woke()
    await pass(100)
    assert.deepEqual(calls.slice(3), ['connecting 1', 'start 1'])
    assert.notEqual(runs[0], runs[1])
})

test('slow Wi-Fi after wake: waits without using up attempts, also when the system says it is online', async () => {
    const recovery = createStreaming(false)
    sleep(3600*1000)
    reachable = false
    recovery.woke()
    await pass(90*1000)
    assert.deepEqual(calls, ['connecting 1', 'waiting'])
    reachable = true
    await pass(1000)
    assert.deepEqual(calls.slice(2), ['stop first', 'start 1'])
})

test('connection closes just after wake, before the Wi-Fi is back', async () => {
    const recovery = createStreaming(true)
    sleep(3600*1000)
    reachable = false
    recovery.woke()
    await pass(1000)
    recovery.connectionClosed(0)
    await pass(30*1000)
    assert.ok(! calls.includes('leave'), 'must not go back to the menu')
    reachable = true
    await pass(1000)
    assert.equal(calls.at(-1), 'start 1')
})

test('connection closes just after wake, when the Wi-Fi is already back', async () => {
    const recovery = createStreaming(true)
    sleep(3600*1000)
    recovery.woke()
    await pass(5000)
    recovery.connectionClosed(0)
    await pass(3000)
    assert.equal(calls.at(-1), 'start 1')
})

test('stream ended by the console long after a wake leaves', async () => {
    const recovery = createStreaming(true)
    recovery.woke()
    await pass(5*60*1000)
    recovery.connectionClosed(0)
    await pass(60*1000)
    assert.deepEqual(calls, ['connecting 0', 'leave'])
})

test('gives up when the system says it is online, but nothing can be reached', async () => {
    const recovery = createStreaming()
    reachable = false
    recovery.connectionLost(0)
    await pass(NETWORK_TIMEOUT - 5000)
    assert.ok(! calls.includes('leave with error'))
    await pass(10*1000)
    assert.equal(calls.at(-1), 'leave with error')
    assert.equal(runs.length, 0)
})

test('cancel while waiting for the network', async () => {
    const recovery = createStreaming()
    reachable = false
    recovery.connectionLost(0)
    await pass(5000)
    recovery.dispose()
    reachable = true
    await pass(60*1000)
    assert.deepEqual(calls, ['connecting 1', 'waiting'])
})

test('sleep does not count as waiting for the network', async () => {
    for(const wakeSignalAfter of [700, 0]){
        calls = []
        online = true
        const recovery = createStreaming()
        // Going to sleep: the network goes down first, so the wait starts before the sleep
        online = false
        recovery.connectionClosed(0)
        recovery.networkLost()
        await pass(300)
        sleep(2*3600*1000)
        // The next check of the network can come before the wake signal, or there is no signal at all
        await pass(wakeSignalAfter)
        if(wakeSignalAfter > 0){
            recovery.woke()
        }
        await pass(9000)
        assert.ok(! calls.includes('leave with error'), 'must still be waiting')
        online = true
        await pass(600)
        assert.equal(calls.at(-1), 'start 1')
    }
})
