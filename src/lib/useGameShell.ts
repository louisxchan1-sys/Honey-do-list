// 單款精修遊戲共用的外觀主題、首次教學與靜音控制 hook。
import { useState } from 'react'
import { getSavedTheme, hasSeenTutorial, markTutorialSeen, saveTheme, type RefinedGameId } from './arcadePrefs'
import { isMuted, setMuted, sfx } from './sfx'

export function useGameShell(game: RefinedGameId) {
  const [theme, setThemeState] = useState(() => getSavedTheme(game))
  const [showTutorial, setShowTutorial] = useState(() => !hasSeenTutorial(game))
  const [muted, setMutedState] = useState(isMuted)

  const setTheme = (id: string) => {
    sfx('tap')
    saveTheme(game, id)
    setThemeState(id)
  }

  const closeTutorial = () => {
    sfx('tap')
    markTutorialSeen(game)
    setShowTutorial(false)
  }

  const openTutorial = () => {
    sfx('tap')
    setShowTutorial(true)
  }

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    setMutedState(next)
    if (!next) sfx('tap')
  }

  return { theme, setTheme, showTutorial, openTutorial, closeTutorial, muted, toggleMute }
}
