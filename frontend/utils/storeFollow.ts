// Seguir una tienda = seguir a su dueño (el mismo "Seguir" del perfil).
export function followersLabel(count: number): string {
  const n = Math.max(0, Math.floor(Number(count) || 0))
  return n === 1 ? '1 seguidor' : `${n} seguidores`
}

/** Estado tras seguir / dejar de seguir (nunca baja de 0). */
export function nextFollowState(
  state: { isFollowing: boolean; followersCount: number },
  follow: boolean,
): { isFollowing: boolean; followersCount: number } {
  if (state.isFollowing === follow) return state
  return {
    isFollowing: follow,
    followersCount: Math.max(0, state.followersCount + (follow ? 1 : -1)),
  }
}
