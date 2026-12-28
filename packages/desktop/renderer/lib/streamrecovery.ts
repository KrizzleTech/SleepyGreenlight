// Decides when a lost stream has to be started again, and when to stop trying.
//
// Every (re)start of the stream is a new "run". Events that arrive from an older run are ignored, so a player that is
// being closed can not disturb the stream that replaces it. This class has no UI and no IPC, see StreamRecoveryHost.

export interface StreamRecoveryHost {
    // Show the connecting screen, without a stream. attempt is 0 while it is not known yet if we will reconnect.
    showConnecting: (attempt:number) => void;
    // Start a new stream session to the same target.
    startStream: (run:number, attempt:number) => void;
    // End a session on the server.
    stopSession: (sessionId:string) => Promise<unknown>;
    // Leave the stream page. error is set when all attempts failed.
    leave: (error?:unknown) => void;
    // What the system reports. Can still be true just after a wake, when the Wi-Fi is not connected yet.
    isOnline: () => boolean;
    // Tries a real connection.
    isReachable: () => Promise<boolean>;
    // The network is not back yet. Called once per attempt.
    waitingForNetwork: (attempt:number) => void;
}

export const MAX_ATTEMPTS = 6
export const RETRY_DELAYS = [0, 2000, 4000, 8000, 15*1000, 15*1000]
export const ATTEMPT_TIMEOUT = 45*1000
export const NETWORK_TIMEOUT = 2*60*1000
export const NETWORK_POLL = 500
export const STOP_TIMEOUT = 5*1000
// How long to look for the cause of a closed connection
export const CLOSE_GRACE = 2000
export const CLOCK_JUMP = 5*1000
// A connection that closes this soon after a wake was broken by the sleep, it was not ended by the console
export const WAKE_WINDOW = 60*1000

export default class StreamRecovery {

    _host:StreamRecoveryHost
    _isEnabled:boolean

    _phase:'starting'|'streaming'|'closed'|'reconnecting'|'ended' = 'starting'
    _run = 0
    _attempt = 0
    _lastWake = 0
    _hasStreamed = false
    _isUserLeaving = false
    _timer:ReturnType<typeof setTimeout>|undefined
    _healthCheck:(() => Promise<boolean>)|undefined

    _sessionId = ''
    // Sessions that have been replaced, but are not confirmed to be ended on the server
    _oldSessions = new Set<string>()

    constructor(host:StreamRecoveryHost, isEnabled:boolean){
        this._host = host
        this._isEnabled = isEnabled
    }

    // Events from the stream

    sessionStarted(run:number, sessionId:string){
        if(this._isStale(run)){
            // The session was created after we stopped waiting for it
            if(this._isEnabled){
                this._host.stopSession(sessionId).catch(() => undefined)
            }
            return
        }
        this._sessionId = sessionId
    }

    connected(run:number, healthCheck?:() => Promise<boolean>){
        if(this._isStale(run)){
            return
        }
        clearTimeout(this._timer)
        this._phase = 'streaming'
        this._hasStreamed = true
        this._attempt = 0
        this._healthCheck = healthCheck
    }

    userLeaving(){
        this._isUserLeaving = true
    }

    // The connection was closed: by the user, by the console, or because the network went down.
    connectionClosed(run:number){
        if(this._isStale(run) || this._phase === 'closed'){
            return
        }

        if(this._isUserLeaving || ! this._isEnabled){
            this._end()
            return
        }

        if(this._phase === 'starting' && this._attempt > 0){
            this._reconnect('connection closed while reconnecting')
            return
        }

        // On suspend the network goes down first, which closes the connection just before the computer sleeps.
        // Wait a moment to tell that apart from a stream that was ended by the console.
        const closedAt = Date.now()
        const wasOnline = this._host.isOnline()
        const hasJustWoken = closedAt - this._lastWake < WAKE_WINDOW
        const closedRun = this._newRun('closed')
        this._host.showConnecting(0)

        this._timer = setTimeout(() => {
            const hasSlept = Date.now() - closedAt > CLOSE_GRACE + CLOCK_JUMP
            if(hasSlept || hasJustWoken || ! wasOnline || ! this._host.isOnline()){
                this._reconnect('connection closed by sleep or network loss')
                return
            }
            this._isReachable().then((isReachable) => {
                if(this._isStale(closedRun)){
                    return
                }
                if(isReachable){
                    this._end()
                } else {
                    this._reconnect('connection closed, network not reachable')
                }
            })
        }, CLOSE_GRACE)
    }

    // The connection failed without being closed.
    connectionLost(run:number){
        if(! this._isStale(run) && this._isEnabled && this._hasStreamed && ! this._isUserLeaving){
            this._reconnect('connection lost')
        }
    }

    // Returns false if this was not a reconnect, the caller has to show the error in that case.
    startFailed(run:number, error:unknown):boolean {
        if(this._isStale(run)){
            return true
        }
        if(this._attempt === 0){
            return false
        }
        this._reconnect('attempt failed', error)
        return true
    }

    // Events from the system

    networkLost(){
        if(this._phase === 'closed' && this._isEnabled){
            this._reconnect('network lost')
        }
    }

    woke(){
        if(! this._isEnabled || this._phase === 'ended' || this._isUserLeaving){
            return
        }
        this._lastWake = Date.now()

        if(this._phase !== 'streaming'){
            // Whatever was in progress is not going to finish. Start over, with all attempts available.
            this._attempt = 0
            this._reconnect('woke up while not connected')
            return
        }

        const run = this._run
        const check = (this._healthCheck !== undefined) ? this._healthCheck() : Promise.resolve(false)
        check.catch(() => false).then((isAlive) => {
            if(! isAlive){
                this.connectionLost(run)
            }
        })
    }

    dispose(){
        const pending = this._phase !== 'streaming' && this._attempt > 0 ? this._sessionId : ''
        this._newRun('ended')
        if(pending !== ''){
            this._host.stopSession(pending).catch(() => undefined)
        }
    }

    _isStale(run:number){
        return run !== this._run || this._phase === 'ended'
    }

    _newRun(phase:StreamRecovery['_phase']){
        clearTimeout(this._timer)
        this._healthCheck = undefined
        this._phase = phase
        return ++this._run
    }

    _end(error?:unknown){
        this._newRun('ended')
        this._host.leave(error)
    }

    _reconnect(reason:string, error?:unknown){
        const run = this._newRun('reconnecting')
        this._attempt++
        console.log('[streamrecovery] Reconnecting, attempt', this._attempt, 'reason:', reason, (error !== undefined) ? JSON.stringify(error) : '')

        if(this._sessionId !== ''){
            this._oldSessions.add(this._sessionId)
            this._sessionId = ''
        }

        if(this._attempt > MAX_ATTEMPTS){
            this._end(error ?? reason)
            return
        }

        this._host.showConnecting(this._attempt)
        this._timer = setTimeout(() => this._waitForNetwork(run), RETRY_DELAYS[this._attempt - 1])
    }

    _isReachable():Promise<boolean> {
        return this._host.isOnline() ? this._host.isReachable().catch(() => false) : Promise.resolve(false)
    }

    // An attempt only starts when the network works, so a slow Wi-Fi does not use up the attempts.
    // waited is the time spent awake. The clock can not be used for the limit as a whole: the wait often starts just before
    // the computer sleeps, and would be over at the moment it wakes up.
    _waitForNetwork(run:number, waited = 0){
        const checkedAt = Date.now()
        this._isReachable().then((isReachable) => {
            if(this._isStale(run)){
                return
            }

            if(isReachable){
                this._stopOldSessions().then(() => this._start(run))
            } else if(waited > NETWORK_TIMEOUT){
                this._end('No network connection')
            } else {
                if(waited === 0){
                    this._host.waitingForNetwork(this._attempt)
                }
                const checkTime = Math.min(Math.max(Date.now() - checkedAt, 0), CLOCK_JUMP)
                this._timer = setTimeout(() => this._waitForNetwork(run, waited + checkTime + NETWORK_POLL), NETWORK_POLL)
            }
        })
    }

    _stopOldSessions():Promise<unknown> {
        const stops = Array.from(this._oldSessions).map((sessionId) => {
            return this._host.stopSession(sessionId).then(() => this._oldSessions.delete(sessionId)).catch((error) => {
                console.log('[streamrecovery] Failed to stop the old session, continuing:', JSON.stringify(error))
            })
        })
        // A request that was sent while the network was changing can hang
        return Promise.race([Promise.all(stops), new Promise((resolve) => setTimeout(resolve, STOP_TIMEOUT))])
    }

    _start(run:number){
        if(this._isStale(run)){
            return
        }
        this._phase = 'starting'
        this._timer = setTimeout(() => this.startFailed(run, 'Timeout'), ATTEMPT_TIMEOUT)
        this._host.startStream(run, this._attempt)
    }
}
