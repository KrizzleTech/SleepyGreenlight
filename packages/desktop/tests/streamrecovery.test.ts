// Run with: node --test tests/streamrecovery.test.ts (Node 22.18 or newer)
import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore Node needs the file extension
import StreamRecovery, { ATTEMPT_TIMEOUT, CLOSE_GRACE, MAX_ATTEMPTS, NETWORK_TIMEOUT } from '../renderer/lib/streamrecovery.ts'

let now = 0
let calls:string[] = []
let online = true
let runs:number[] = []

beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout'] })
    now = 1000000
    mock.method(Date, 'now', () => now)
    mock.method(console, 'log', () => undefined)
    calls = []
    runs = []
    online = true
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
    assert.deepEqual(calls, ['connecting 0', 'connecting 1', 'stop first', 'start 1'])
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
    assert.deepEqual(calls, ['connecting 0', 'connecting 1'])
    online = true
    await pass(600)
    assert.deepEqual(calls.slice(2), ['stop first', 'start 1'])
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
    assert.deepEqual(calls, ['connecting 1', 'leave with error'])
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
