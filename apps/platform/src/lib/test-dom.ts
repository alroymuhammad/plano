import { GlobalWindow } from 'happy-dom'

const window = new GlobalWindow({ url: 'http://localhost/' })

/** Node has its own event classes, but happy-dom only dispatches its own, so Radix's CustomEvent needs these. */
const HAPPY_DOM_EVENT_CLASSES = new Set(['Event', 'CustomEvent', 'EventTarget'])

for (const name of Object.getOwnPropertyNames(window)) {
  if (!(name in globalThis) || HAPPY_DOM_EVENT_CLASSES.has(name)) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get: () => Reflect.get(window, name),
    })
  }
}
