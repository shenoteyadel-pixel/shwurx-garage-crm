export const TEAM_PERFORMANCE_ROLES = ["owner", "general_manager"]

export function canSeeTeamPerformance(role: string) {
  return TEAM_PERFORMANCE_ROLES.includes(role)
}
