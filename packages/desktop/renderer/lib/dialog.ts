// Replacement for window.confirm() and window.alert(). Those block the whole page, which also stops reading the controller.
// The dialogs are drawn by components/ui/dialog.tsx.

export interface Dialog {
    message: string;
    isConfirm: boolean;
    close: (result:boolean) => void;
}

let dialogs:Dialog[] = []
let listener:(dialogs:Dialog[]) => void = () => undefined

function open(message:string, isConfirm:boolean):Promise<boolean> {
    // Repeating errors should not pile up
    if(dialogs.some((dialog) => dialog.message === message)){
        return Promise.resolve(false)
    }

    return new Promise((resolve) => {
        const dialog = {
            message: message,
            isConfirm: isConfirm,
            close: (result:boolean) => {
                dialogs = dialogs.filter((item) => item !== dialog)
                listener(dialogs)
                resolve(result)
            },
        }
        dialogs = [...dialogs, dialog]
        listener(dialogs)
    })
}

export function confirmDialog(message:string):Promise<boolean> {
    return open(message, true)
}

export function alertDialog(message:unknown):void {
    open(String(message), false)
}

export function onDialogsChanged(callback:(dialogs:Dialog[]) => void):() => void {
    listener = callback
    callback(dialogs)
    return () => {
        listener = () => undefined
    }
}
