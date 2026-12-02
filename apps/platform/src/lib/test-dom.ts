import { GlobalWindow } from 'happy-dom'

const window = new GlobalWindow({ url: 'http://localhost/' })

for (const name of Object.getOwnPropertyNames(window)) {
  if (!(name in globalThis)) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get: () => Reflect.get(window, name),
    })
  }
}
