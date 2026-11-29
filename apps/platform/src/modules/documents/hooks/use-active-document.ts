import { createContext, useContext, useEffect, type Dispatch, type SetStateAction } from 'react'

export type ActiveDocument = {
  key: string
  title: string
  getContext: () => { title: string; content: string }
  appendContent: (text: string) => void
}

export const ActiveDocumentContext = createContext<Dispatch<SetStateAction<ActiveDocument | null>>>(
  () => {},
)

export function useActiveDocument({ key, title, getContext, appendContent }: ActiveDocument) {
  const setActiveDocument = useContext(ActiveDocumentContext)

  useEffect(() => {
    setActiveDocument({ key, title, getContext, appendContent })
  }, [setActiveDocument, key, title, getContext, appendContent])

  useEffect(() => {
    return () => {
      setActiveDocument((current) => (current?.key === key ? null : current))
    }
  }, [setActiveDocument, key])
}
