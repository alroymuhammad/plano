import * as React from 'react'
import { GlobalWindow } from 'happy-dom'

/**
 * tsx compiles JSX in @plano/ui shadcn components with classic React.createElement.
 */
Object.assign(globalThis, { React })

const window = new GlobalWindow({ url: 'http://localhost/' })

/**
 * Node ships its own Event and CustomEvent, which happy-dom elements reject in dispatchEvent.
 * Radix dispatches CustomEvent for focus handling.
 */
const replacedGlobals = new Set(['Event', 'CustomEvent'])

for (const name of Object.getOwnPropertyNames(window)) {
  if (!(name in globalThis) || replacedGlobals.has(name)) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get: () => Reflect.get(window, name),
    })
  }
}
