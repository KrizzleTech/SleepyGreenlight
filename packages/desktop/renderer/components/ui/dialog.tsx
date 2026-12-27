import React from 'react'
import { useTranslation } from 'react-i18next'
import Button from './button'
import { Dialog as DialogData, alertDialog, onDialogsChanged } from '../../lib/dialog'

// Shows the dialogs that are opened with lib/dialog.ts, one at a time.
function Dialog() {
    const { t } = useTranslation()
    const [dialogs, setDialogs] = React.useState<DialogData[]>([])
    const dialog = dialogs[0]

    React.useEffect(() => {
        const nativeAlert = window.alert
        window.alert = alertDialog
        const stopListening = onDialogsChanged(setDialogs)

        return () => {
            window.alert = nativeAlert
            stopListening()
        }
    }, [])

    React.useEffect(() => {
        if(dialog === undefined){
            return
        }

        const onKeyDown = (event:KeyboardEvent) => {
            if(event.key === 'Enter' || event.key === 'Escape'){
                event.preventDefault()
                event.stopPropagation()
                dialog.close(event.key === 'Enter')
            }
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
    }, [dialog])

    if(dialog === undefined){
        return null
    }

    return (
        <div id="component_dialog" role="alertdialog" aria-modal="true" aria-describedby="component_dialog_message">
            <div id="component_dialog_modal">
                <p id="component_dialog_message">{ dialog.message }</p>

                <div id="component_dialog_buttons">
                    <Button label={ t('dialog.ok') } className='btn-primary' onClick={ () => dialog.close(true) }></Button>
                    { dialog.isConfirm ? <Button label={ t('dialog.cancel') } onClick={ () => dialog.close(false) }></Button> : '' }
                </div>
            </div>
        </div>
    )
}

export default Dialog
