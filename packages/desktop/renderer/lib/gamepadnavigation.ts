// Lets the menus be used with a controller: D-pad or left stick to move, A to select, B to go back.
// Left and right change the value of a selected slider or dropdown.
//
// The selection is not the browser's focus, because the buttons of the UI remove the focus from themselves.
// It is marked with the attribute 'data-gamepad-selected' and drawn as a frame on top of the page, see styles.css.
//
// An open dialog (components/ui/dialog.tsx) gets all input until it is closed.

type Direction = 'up'|'down'|'left'|'right'
type Rect = Pick<DOMRect, 'left'|'right'|'top'|'bottom'>

const POLL_INTERVAL = 50
const REPEAT_DELAY = 400
const REPEAT_INTERVAL = 130
const STICK_THRESHOLD = 0.6
const SCROLL_STEP = 150

const ATTRIBUTE = 'data-gamepad-selected'
const FRAME_ID = 'gamepad_selection'
const FRAME_MARGIN = 5
const SELECTOR = 'a, button:not(:disabled), input:not(:disabled), select:not(:disabled)'

// Returns the index of the closest rect in the given direction, or -1.
export function findNext(from:Rect, rects:Rect[], direction:Direction):number {
    let best = -1
    let bestScore = Infinity

    rects.forEach((to, index) => {
        const isVertical = direction === 'up' || direction === 'down'
        const centerDelta = isVertical ? (to.top + to.bottom - from.top - from.bottom) / 2 : (to.left + to.right - from.left - from.right) / 2
        const distance = (direction === 'up' || direction === 'left') ? -centerDelta : centerDelta
        // The gap between both on the other axis. 0 when they are in the same row or column.
        const gap = isVertical ? Math.max(0, to.left - from.right, from.left - to.right) : Math.max(0, to.top - from.bottom, from.top - to.bottom)

        // More sideways than forward is not in this direction
        if(distance < 4 || gap > distance * 2){
            return
        }

        // Prefer the best aligned one when several are equally close
        const offset = Math.abs(isVertical ? to.left + to.right - from.left - from.right : to.top + to.bottom - from.top - from.bottom) / 2
        const score = distance + gap * 3 + offset * 0.1
        if(score < bestScore){
            best = index
            bestScore = score
        }
    })

    return best
}

function getDialog():HTMLElement|null {
    return document.getElementById('component_dialog')
}

function getTargets():HTMLElement[] {
    return Array.from((getDialog() ?? document).querySelectorAll<HTMLElement>(SELECTOR)).filter((element) => {
        // A button inside a link is one target
        return element.parentElement?.closest('a, button') === null
            && element.getClientRects().length > 0
            && window.getComputedStyle(element).visibility !== 'hidden'
    })
}

// The area of an element including its content. An inline link does not cover the image, icon or button that it contains.
function getRect(element:HTMLElement):Rect {
    const rects = [element, ...Array.from(element.querySelectorAll('*'))]
        .map((item) => item.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)

    return {
        left: Math.min(...rects.map((rect) => rect.left)),
        right: Math.max(...rects.map((rect) => rect.right)),
        top: Math.min(...rects.map((rect) => rect.top)),
        bottom: Math.max(...rects.map((rect) => rect.bottom)),
    }
}

function getSelected():HTMLElement|null {
    return document.querySelector<HTMLElement>('['+ATTRIBUTE+']')
}

function drawFrame(){
    const selected = getSelected()
    let frame = document.getElementById(FRAME_ID)

    if(selected === null || selected.getClientRects().length === 0){
        frame?.remove()
        return
    }

    if(frame === null){
        frame = document.createElement('div')
        frame.id = FRAME_ID
        document.body.appendChild(frame)
    }

    // Stay inside of the window, so all sides are visible
    const rect = getRect(selected)
    const left = Math.max(2, rect.left - FRAME_MARGIN)
    const top = Math.max(2, rect.top - FRAME_MARGIN)
    frame.style.left = left+'px'
    frame.style.top = top+'px'
    frame.style.width = (Math.min(window.innerWidth - 2, rect.right + FRAME_MARGIN) - left)+'px'
    frame.style.height = (Math.min(window.innerHeight - 2, rect.bottom + FRAME_MARGIN) - top)+'px'
}

function select(element:HTMLElement|null){
    document.querySelectorAll('['+ATTRIBUTE+']').forEach((item) => item.removeAttribute(ATTRIBUTE))
    if(element !== null){
        element.setAttribute(ATTRIBUTE, '')
        element.scrollIntoView({ block: 'center' })
    }
    drawFrame()
}

function selectDefault(){
    const targets = getTargets().filter((element) => element.closest('#component_header, #app_sidebar, #component_streamcomponent_gamebar') === null)
    select(targets.find((element) => element.matches('.btn-primary') || element.querySelector('.btn-primary') !== null) ?? targets[0] ?? null)
}

// Returns false if the element has no value to change
function changeValue(element:HTMLElement, direction:Direction):boolean {
    const step = (direction === 'right') ? 1 : -1

    if(element instanceof HTMLSelectElement){
        const index = element.selectedIndex + step
        if(index >= 0 && index < element.options.length){
            element.selectedIndex = index
            element.dispatchEvent(new Event('change', { bubbles: true }))
        }
        return true
    }

    if(element instanceof HTMLInputElement && element.type === 'range'){
        const value = element.valueAsNumber + step * (Number(element.step) || 1)
        // React only notices a change that was made with the original setter
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, String(value))
        element.dispatchEvent(new Event('input', { bubbles: true }))
        return true
    }

    return false
}

function move(direction:Direction){
    const selected = getSelected()
    if(selected === null){
        selectDefault()
        return
    }

    if((direction === 'left' || direction === 'right') && changeValue(selected, direction)){
        return
    }

    const targets = getTargets().filter((element) => element !== selected)
    const next = findNext(getRect(selected), targets.map(getRect), direction)
    if(next >= 0){
        select(targets[next])
    } else if(direction === 'up' || direction === 'down'){
        document.getElementById('app_body')?.scrollBy({ top: (direction === 'down') ? SCROLL_STEP : -SCROLL_STEP })
    }
}

function activate(){
    const selected = getSelected()
    if(selected === null){
        selectDefault()
    } else if(selected instanceof HTMLInputElement && selected.type === 'text'){
        selected.focus()
    } else {
        // The click bubbles up to the link when it wraps a button
        (selected.querySelector('button') ?? selected).click()
    }
}

function goBack(){
    const dialog = getDialog()
    if(dialog !== null){
        // Cancel, or the only button
        Array.from(dialog.querySelectorAll('button')).pop()?.click()
        return
    }

    if(! window.location.pathname.startsWith('/home')){
        window.history.back()
    }
}

function readInput():{ direction:Direction|undefined, isA:boolean, isB:boolean } {
    const pads = Array.from(navigator.getGamepads()).filter((pad) => pad !== null && pad.mapping === 'standard')
    const isPressed = (button:number) => pads.some((pad) => pad.buttons[button]?.pressed === true)
    const isTilted = (axis:number, sign:number) => pads.some((pad) => pad.axes[axis] * sign > STICK_THRESHOLD)

    let direction:Direction|undefined
    if(isPressed(12) || isTilted(1, -1)){
        direction = 'up'
    } else if(isPressed(13) || isTilted(1, 1)){
        direction = 'down'
    } else if(isPressed(14) || isTilted(0, -1)){
        direction = 'left'
    } else if(isPressed(15) || isTilted(0, 1)){
        direction = 'right'
    }

    return { direction: direction, isA: isPressed(0), isB: isPressed(1) }
}

// Returns a function that stops the navigation.
export function startGamepadNavigation():() => void {
    let previous = readInput()
    let repeatAt = 0
    let isInUse = false
    let lastDialog:HTMLElement|null = null
    let selectedBeforeDialog:HTMLElement|null = null

    const interval = setInterval(() => {
        const input = readInput()
        const last = previous
        previous = input

        const dialog = getDialog()
        if(dialog !== lastDialog){
            if(dialog !== null){
                selectedBeforeDialog = (lastDialog === null) ? getSelected() : selectedBeforeDialog
                if(isInUse || navigator.getGamepads().some((pad) => pad !== null)){
                    selectDefault()
                }
            } else {
                select(selectedBeforeDialog?.isConnected ? selectedBeforeDialog : null)
            }
            lastDialog = dialog
        }

        // During a stream the controller belongs to the game
        if((document.getElementById('streamComponentHolder') !== null && dialog === null) || ! document.hasFocus()){
            select(null)
            return
        }

        if(input.direction !== undefined && (input.direction !== last.direction || Date.now() >= repeatAt)){
            repeatAt = Date.now() + ((input.direction !== last.direction) ? REPEAT_DELAY : REPEAT_INTERVAL)
            isInUse = true
            move(input.direction)
        } else if(input.isA && ! last.isA){
            isInUse = true
            activate()
        } else if(input.isB && ! last.isB){
            isInUse = true
            goBack()
        } else if(isInUse && getSelected() === null){
            // The page has changed
            selectDefault()
        }
        drawFrame()
    }, POLL_INTERVAL)

    const onMouseDown = (event:MouseEvent) => {
        if(event.isTrusted){
            isInUse = false
            select(null)
        }
    }
    window.addEventListener('mousedown', onMouseDown)

    return () => {
        clearInterval(interval)
        window.removeEventListener('mousedown', onMouseDown)
        select(null)
    }
}
