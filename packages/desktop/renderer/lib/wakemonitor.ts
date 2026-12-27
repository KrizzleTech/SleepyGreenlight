import Ipc from './ipc'

// Tells its listeners when the computer woke up from sleep.
//
// Two independent signals are used, because the system event does not arrive on every platform or session type:
// - 'onSystemResume', sent by the main process when Electron's powerMonitor reports a resume
// - a jump of the clock: timers stand still during sleep, so the time between two ticks is far too long after it

const TICK_INTERVAL = 1000
const CLOCK_JUMP = 5*1000
// Both signals normally arrive for the same wake. The second one is ignored.
const SAME_WAKE = 5*1000

const listeners = new Set<() => void>()
let isStarted = false
let lastWake = 0

function onWakeSignal(source:string){
    if(Date.now() - lastWake < SAME_WAKE){
        return
    }

    lastWake = Date.now()
    console.log('[wakemonitor] Wake detected by:', source)
    listeners.forEach((listener) => listener())
}

function start(){
    isStarted = true

    Ipc.onAction('streaming', 'onSystemResume', () => onWakeSignal('system event'))

    let lastTick = Date.now()
    setInterval(() => {
        const elapsed = Date.now() - lastTick
        lastTick = Date.now()

        if(elapsed > TICK_INTERVAL + CLOCK_JUMP){
            onWakeSignal('clock jump of '+Math.round(elapsed / 1000)+'s')
        }
    }, TICK_INTERVAL)
}

// Returns a function that removes the listener.
export function onWake(listener:() => void):() => void {
    if(isStarted === false){
        start()
    }

    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}
