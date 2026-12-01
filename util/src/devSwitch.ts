// A switch for working on an app in development, flipped from the browser
// console rather than the page's address, and kept in localStorage. It takes
// effect on the reload it makes: what follows from it is decided as the page
// boots and renders, and a flip mid-page would leave the page half-converted.
//
// devSwitch(name, key) puts a function called `name` on the window. Called
// bare it stores true under `key`, with false it stores false, and with null it
// clears the key; each then reloads. devSwitch answers what is stored: true,
// false, or null where nothing is. Every boot with a value stored says so in
// the console — a switch set weeks ago is otherwise a browser that quietly
// disagrees with every other.
export const devSwitch = (name: string, key: string): boolean | null => {
    Object.assign(window, {
        [name]: (on: boolean | null = true) => {
            if (on === null) localStorage.removeItem(key)
            else localStorage.setItem(key, String(on))
            location.reload()
        }
    })
    const stored = localStorage.getItem(key)
    if (stored === null) return null
    console.info(`${key}: ${stored} — ${name}(null) to clear`)
    return stored === 'true'
}
