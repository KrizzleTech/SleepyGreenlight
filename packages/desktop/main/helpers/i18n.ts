import i18n from 'i18next'

// The main process has its own instance of i18next. Without this, the texts and buttons of its dialogs are empty.
export function initI18n(language = 'en-US'){
    const resources = {}
    // @ts-ignore
    const context = require.context('../../renderer/languages', false, /\.json$/)
    context.keys().forEach((key:string) => {
        resources[key.replace('./', '').replace('.json', '')] = context(key)
    })

    i18n.init({
        resources,
        lng: language,
        fallbackLng: 'en-US',
        interpolation: {
            escapeValue: false,
        },
    })
}
