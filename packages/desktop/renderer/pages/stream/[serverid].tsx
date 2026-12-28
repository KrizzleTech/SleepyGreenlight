import React from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import xCloudPlayer from 'xbox-xcloud-player'

import { useSettings } from '../../context/userContext'
import StreamComponent from '../../components/ui/streamcomponent'
import StreamPreload from '../../components/ui/streampreload'
import Ipc from '../../lib/ipc'
import StreamRecovery from '../../lib/streamrecovery'
import { isReceiving, watchConnection } from '../../lib/connectionhealth'
import { onWake } from '../../lib/wakemonitor'
import { useTranslation } from 'react-i18next'

interface StreamProps {
    recovery: StreamRecovery;
    run: number;
    attempt: number;
}

function Stream({ recovery, run, attempt }: StreamProps) {
    const router = useRouter()
    const { settings } = useSettings()
    const { t } = useTranslation()

    let streamStateInterval
    let keepaliveInterval
    let stopWatching

    const [xPlayer, setxPlayer] = React.useState(undefined)
    const [sessionId, setSessionId] = React.useState('')
    const [queueTime, setQueueTime] = React.useState(0)

    // While reconnecting, a failed attempt is retried instead of shown
    function showError(message:string, error:any){
        if(recovery.startFailed(run, error) === false){
            alert(message)
        }
    }

    React.useEffect(() => {
        // Detect stream type and title / server id
        let streamType = 'home'
        let serverId = router.query.serverid
        if((router.query.serverid as string).substr(0, 6) === 'xcloud'){
            streamType = 'cloud'
            serverId = (router.query.serverid as string).substr(7)
        }

        if(xPlayer !== undefined){
            document.getElementById('streamComponentHolder').innerHTML = '<div id="streamComponent" class="size_'+settings.video_size+'"></div>'
            xPlayer.bind()
            stopWatching = watchConnection(xPlayer._webrtcClient, () => recovery.connectionLost(run))

            // Set bitrates & video codec profiles
            if((streamType === 'cloud') ? settings.xcloud_bitrate : settings.xhome_bitrate > 0){
                xPlayer.setVideoBitrate((streamType === 'cloud') ? settings.xcloud_bitrate : settings.xhome_bitrate)
            }

            if(settings.video_profiles.length > 0){
                xPlayer.setCodecPreferences('video/H264', { profiles: settings.video_profiles || [] }) // 4d = high, 42e = mid, 420 = low
            }

            // Stream is ready so we start the player
            xPlayer.setControllerRumble(settings.controller_vibration)
            xPlayer.setSdpHandler((client, offer) => {
                Ipc.send('streaming', 'sendChatSdp', {
                    sessionId: sessionId,
                    sdp: offer.sdp,
                }).then((sdpResponse) => {
                    xPlayer.setRemoteOffer(sdpResponse.sdp)

                }).catch((error) => {
                    console.log('ChatSDP Exchange error:', error)
                    alert(t('errors.chatSDPExchangeError') + ' ' + JSON.stringify(error))
                })
            })

            xPlayer.createOffer().then((offer:any) => {
                Ipc.send('streaming', 'sendSdp', {
                    sessionId: sessionId,
                    sdp: offer.sdp,
                }).then((sdpResult:any) => {
                    xPlayer.setRemoteOffer(sdpResult.sdp)

                    // Gather candidates
                    const iceCandidates = xPlayer.getIceCandidates()
                    const candidates = []
                    for(const candidate in iceCandidates){
                        candidates.push({
                            candidate: iceCandidates[candidate].candidate,
                            sdpMLineIndex: iceCandidates[candidate].sdpMLineIndex,
                            sdpMid: iceCandidates[candidate].sdpMid,
                        })
                    }

                    Ipc.send('streaming', 'sendIce', {
                        sessionId: sessionId,
                        ice: candidates,
                    }).then((iceResult:any) => {
                        console.log(iceResult)
                        xPlayer.setIceCandidates(iceResult)

                        // All done. Waiting for the event 'connectionstate' to be triggered

                    }).catch((error) => {
                        console.log('ICE Exchange error:', error)
                        showError(t('errors.ICEExchangeError') + ' ' + JSON.stringify(error), error)
                    })

                }).catch((error) => {
                    console.log('SDP Exchange error:', error)
                    showError(t('errors.SDPExchangeError') + ' ' + JSON.stringify(error), error)
                })
            })

            xPlayer.getEventBus().on('connectionstate', (event) => {
                console.log('connectionstate changed:', event)

                if(event.state === 'connected'){
                    recovery.connected(run, () => isReceiving(xPlayer._webrtcClient))
                }

                const connStatus = document.getElementById('component_streamcomponent_connectionstatus')
                if(connStatus !== null){
                    if(event.state === 'connected'){
                        connStatus.innerText = t('streamWindow.clientHasBeenDisconnected')
                        document.getElementById('component_streamcomponent_loader').className = 'hidden'

                        // Set audio / Video settings
                        // @TODO: Implement api's in xbox-xcloud-player
                        if(settings.audio_enabled === false){
                            xPlayer._audioComponent._audioRender.muted = true
                        }

                        if(settings.video_enabled === false){
                            xPlayer._videoComponent._videoRender.style.opacity = 0
                        }

                        // Start keepalive loop
                        keepaliveInterval = setInterval(() => {
                            Ipc.send('streaming', 'sendKeepalive', {
                                sessionId: sessionId,
                            }).then((result) => {
                                console.log('StartStream keepalive:', result)
                            }).catch((error) => {
                                console.error('Failed to send keepalive. Error details:\n'+JSON.stringify(error))
                            })
                        }, 30000) // Send every 30 seconds

                    } else if(event.state === 'new'){
                        connStatus.innerText = t('streamWindow.startingConnection')

                    } else if(event.state === 'connecting'){
                        connStatus.innerText = t('streamWindow.connectingToConsole')

                    }
                }

                if(event.state === 'closed'){
                    // Client has been disconnected. Return to the previous page, or reconnect if this was not intended.
                    recovery.connectionClosed(run)
                }
            })
        } else if(sessionId === '') {
            // Stream is not ready yet, lets start it...

            Ipc.send('streaming', 'startStream', {
                type: streamType,
                target: serverId,
            }).then((result:string) => {
                console.log('StartStream session:', result)
                recovery.sessionStarted(run, result)
                setSessionId(result)

            }).catch((error) => {
                showError(t('errors.failedToStartStream') + '\n' + JSON.stringify(error), error)
            })
        } else {

            streamStateInterval = setInterval(() => {
                Ipc.send('streaming', 'getPlayerState', {
                    sessionId: sessionId,
                }).then((session:any) => {
                    console.log('Player state:', session)

                    switch(session.playerState){
                        case 'pending':
                            // Waiting for console to start
                            break

                        case 'started':
                            // Console is ready
                            clearInterval(streamStateInterval)

                            // Start xPlayer interface
                            setxPlayer(new xCloudPlayer('streamComponent', {
                                ui_systemui: [],
                                input_touch: settings.input_touch || false,
                                input_mousekeyboard: settings.input_mousekeyboard || false,
                                input_legacykeyboard: (settings.input_newgamepad) ? false : true,
                                input_mousekeyboard_config: settings.input_mousekeyboard_config !== undefined ? {
                                    _keymapping: settings.input_mousekeyboard_config,
                                } : undefined as any,
                            }))
                            break

                        case 'failed':
                            // Error
                            clearInterval(streamStateInterval)

                            if(attempt > 0){
                                recovery.startFailed(run, session.errorDetails)
                                break
                            }

                            if(session.errorDetails.code === 'WNSError' && session.errorDetails.message.includes('WaitingForServerToRegister')){
                                // Detected the "WaitingForServerToRegister" error. This means the console is not connected to the xbox servers
                                alert(t('errors.unableToStartStreamSession') + '\n\n' + t('errors.streamErrorResult') + ' ' + session.state + '\n' + t('errors.details') + ' [' + session.errorDetails.code + '] ' + session.errorDetails.message)
                            } else {
                                alert(t('errors.streamErrorResult') + ' ' + session.state + '\n' + t('errors.details') + ' [' + session.errorDetails.code + '] ' + session.errorDetails.message)
                            }
                            console.log('Full stream error:', session.errorDetails)
                            onDisconnect()
                            xPlayer.close()
                            break

                        case 'queued':
                            // Waiting in queue
                            // @TODO: Show queue position
                            if(queueTime === 0){
                                setQueueTime(session.waitingTimes.estimatedTotalWaitTimeInSeconds)
                                console.log('Setting queue to:', session.waitingTimes.estimatedTotalWaitTimeInSeconds)


                            }
                            break
                    }

                }).catch((error) => {
                    showError(t('errors.failedToGetPlayerState') + '\n' + JSON.stringify(error), error)
                })
            }, 1000)
        }

        // Modal window
        return () => {
            if(stopWatching){
                stopWatching()
            }

            if(xPlayer !== undefined){
                xPlayer.close()
            }

            if(keepaliveInterval){
                clearInterval(keepaliveInterval)
            }

            if(streamStateInterval){
                clearInterval(streamStateInterval)
            }
        }
    })

    function gamepadSend(button){
        console.log('Pressed button:', button)
        xPlayer.getChannelProcessor('input').pressButton(0, 'Nexus')
    }

    function onDisconnect(){
        Ipc.send('streaming', 'stopStream', {
            sessionId: sessionId,
        }).then((result) => {
            console.log('Stream stopped:', result)
        })

        if(streamStateInterval){
            clearInterval(streamStateInterval)
        }
    }

    return (
        <React.Fragment>
            <Head>
                <title>Greenlight - {t('streamWindow.pageTitle')} {router.query.serverid}</title>
            </Head>

            { (xPlayer !== undefined) ? <StreamComponent onDisconnect={ () => {
                onDisconnect()
            }} onLeave={ () => {
                recovery.userLeaving()
            }} onMenu={ () => {
                gamepadSend('nexus')
            } } xPlayer={ xPlayer }></StreamComponent> : (queueTime > 0) ?<StreamPreload onDisconnect={ () => {
                onDisconnect()
            }} waitingTime={ queueTime }></StreamPreload> : <StreamPreload attempt={ attempt } onDisconnect={ () => {
                onDisconnect()
            }}></StreamPreload> }
        </React.Fragment>
    )
}

// Rendering Stream again closes its player, so it must not be updated by changes in the page around it.
const MemoizedStream = React.memo(Stream)

function StreamPage() {
    const router = useRouter()
    const { t } = useTranslation()
    const [view, setView] = React.useState({ isConnecting: false, run: 0, attempt: 0, isWaiting: false })

    const translate = React.useRef(t)
    translate.current = t

    // Only home streams can be started again. A cloud session would lose the running game.
    const [recovery] = React.useState(() => new StreamRecovery({
        showConnecting: (attempt) => setView({ isConnecting: true, run: -1, attempt: attempt, isWaiting: false }),
        waitingForNetwork: (attempt) => setView({ isConnecting: true, run: -1, attempt: attempt, isWaiting: true }),
        startStream: (run, attempt) => setView({ isConnecting: false, run: run, attempt: attempt, isWaiting: false }),
        stopSession: (sessionId) => Ipc.send('streaming', 'stopStream', { sessionId: sessionId }),
        isOnline: () => navigator.onLine,
        isReachable: () => Ipc.send('streaming', 'isReachable') as Promise<boolean>,
        leave: (error) => {
            console.log('Client has been disconnected. Returning to prev page.')
            window.history.back()

            if(error !== undefined){
                alert(translate.current('errors.failedToStartStream') + '\n' + JSON.stringify(error))
            }
        },
    }, ! String(router.query.serverid).startsWith('xcloud')))

    React.useEffect(() => {
        const onOffline = () => recovery.networkLost()
        window.addEventListener('offline', onOffline)
        const removeWakeListener = onWake(() => recovery.woke())

        return () => {
            window.removeEventListener('offline', onOffline)
            removeWakeListener()
            recovery.dispose()
        }
    }, [])

    return (view.isConnecting === true) ? <StreamPreload attempt={ view.attempt } isWaitingForNetwork={ view.isWaiting }></StreamPreload> :
        <MemoizedStream key={ view.run } recovery={ recovery } run={ view.run } attempt={ view.attempt }></MemoizedStream>
}

export default StreamPage
