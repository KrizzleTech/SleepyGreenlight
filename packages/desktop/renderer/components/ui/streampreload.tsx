import React from 'react'
import Loader from './loader'
import Card from './card'
import Button from './button'
import { useTranslation } from 'react-i18next'
import { confirmDialog } from '../../lib/dialog'

interface StreamPreloadProps {
  onDisconnect?: () => void;
  waitingTime?: number;
  attempt?: number;
  isWaitingForNetwork?: boolean;
}

function StreamPreload({
    onDisconnect,
    waitingTime = 0,
    attempt = 0,
    isWaitingForNetwork = false,
}: StreamPreloadProps) {
    const { t } = useTranslation()
    const [waitingSeconds, setWaitingSeconds] = React.useState(-1)
    const [hasController, setHasController] = React.useState(false)
    // console.log('outeffect', waitingTime, waitingSeconds)

    if(waitingSeconds < 0 && waitingTime > 0){
        // console.log('setWaitingSeconds', waitingTime)
        setWaitingSeconds(waitingTime)

    } else if(waitingSeconds > 0){
        // console.log('drawWaitingTimes', waitingSeconds)
        drawWaitingTimes(waitingSeconds)
    }

    React.useEffect(() => {
        const update = () => setHasController(navigator.getGamepads().some((pad) => pad !== null))
        update()
        window.addEventListener('gamepadconnected', update)
        window.addEventListener('gamepaddisconnected', update)

        return () => {
            window.removeEventListener('gamepadconnected', update)
            window.removeEventListener('gamepaddisconnected', update)
        }
    }, [])

    function drawWaitingTimes(seconds){
        const formattedWaitingTime = formatWaitingTime(seconds)
        const html = '<div>' + t("streamWindow.estimatedWaitingTimeMessage") + ' ' + '<span id="component_streamcomponent_waitingtimes_seconds">'+formattedWaitingTime+'</span></div>'

        document.getElementById('component_streamcomponent_waitingtimes').innerHTML = html

        const secondsInterval = setInterval(() => {
            seconds--
            setWaitingSeconds(seconds)

            if(document.getElementById('component_streamcomponent_waitingtimes_seconds') !== null){
                document.getElementById('component_streamcomponent_waitingtimes_seconds').innerText = formatWaitingTime(seconds)
            } else {
                clearInterval(secondsInterval)
            }

            if(seconds === 0){
                clearInterval(secondsInterval)
            }
        }, 1000)
    }

    function streamDisconnect(){
        window.history.back()
    }

    async function endStream(){
        if(await confirmDialog(t('streamWindow.endStreamConfirmMessage'))){
            onDisconnect?.()
            window.history.back()
        }
    }

    function formatWaitingTime(rawSeconds: number): string {
        let formattedText = ''

        const hours = Math.floor(rawSeconds / 3600)
        const minutes = Math.floor((rawSeconds % 3600) / 60)
        const seconds = (rawSeconds % 3600) % 60

        if (hours > 0) {
            formattedText += hours + ' ' + t("streamWindow.timeHours") + ', '
        }

        if (minutes > 0) {
            formattedText += minutes + ' ' + t("streamWindow.timeMinutes") + ', '
        }

        if (seconds >= 0) {
            formattedText += seconds + ' ' + t("streamWindow.timeSeconds") + '.'
        }

        if(seconds === 0){
            formattedText += t('streamWindow.itsTakingALittleLonger')
        }

        return formattedText
    }

    return (
        <React.Fragment>
            <div>
                <div id="streamComponent">
                </div>

                <div id="component_streamcomponent_loader">
                    <Card className='padbottom'>
                        <h1>{t("streamWindow.loadingStreamTitle")}</h1>

                        <Loader></Loader>

                        <p>{t("streamWindow.gettingStreamReadyMessage")}</p>
                        <p id="component_streamcomponent_connectionstatus">{isWaitingForNetwork ? t("streamWindow.waitingForNetwork") : (attempt > 0) ? t("streamWindow.reconnecting", { attempt: attempt }) : ''}</p>

                        <p id="component_streamcomponent_waitingtimes"></p>

                        {hasController && <p id="component_streamcomponent_cancelhint">{t("streamWindow.cancelHint")}</p>}
                    </Card>
                </div>

                <div id="component_streamcomponent_gamebar">
                    <div id="component_streamcomponent_gamebar_menu">
                        <div style={{
                            width: '25%',
                        }}>
                            <Button label={<span><i className="fa-solid fa-xmark"></i> {t("streamWindow.endStreamBtn")}</span>} title={t("streamWindow.endStreamBtn")} className='btn-cancel' onClick={ () => {
                                endStream()
                            } }></Button> &nbsp;
                            <Button label={<span><i className="fa-solid fa-xmark"></i></span>} title={t("streamWindow.disconnectBtn")} className='btn' onClick={ () => {
                                streamDisconnect()
                            } }></Button>
                        </div>
                    </div>
                </div>
            </div>
        </React.Fragment>
    )
}

export default StreamPreload
