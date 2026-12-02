import { createContext, useContext, useEffect, type Dispatch, type SetStateAction } from 'react'

export type ActiveDocument = {
  key: string
  title: string
  getContext: () => { title: string; content: string }
  appendContent: (text: string) => void
  flush: () => Promise<boolean>
}

export const ActiveDocumentContext = createContext<Dispatch<SetStateAction<ActiveDocument | null>>>(
  () => {},
)

export function useActiveDocument({
  key,
  title,
  getContext,
  appendContent,
  flush,
}: ActiveDocument) {
  const setActiveDocument = useContext(ActiveDocumentContext)

  useEffect(() => {
    setActiveDocument({ key, title, getContext, appendContent, flush })
  }, [setActiveDocument, key, title, getContext, appendContent, flush])

  useEffect(() => {
    return () => {
      setActiveDocument((current) => (current?.key === key ? null : current))
    }
  }, [setActiveDocument, key])
}
