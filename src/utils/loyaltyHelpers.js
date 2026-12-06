/**
 * Pure business-logic helpers for calculating stamp card slots,
 * milestone progress, and reward lock states outside UI components.
 */

/**
 * Build display descriptors for each position on the 9-stamp card.
 * @param {{ earnedStamps: number, totalSlots: number, milestoneTargets: number[] }} params
 */
export function buildStampSlots({
  earnedStamps,
  totalSlots,
  milestoneTargets,
}) {
  const milestoneSet = new Set(milestoneTargets)

  return Array.from({ length: totalSlots }, (_, index) => {
    const position = index + 1
    return {
      position,
      isEarned: position <= earnedStamps,
      isMilestone: milestoneSet.has(position),
    }
  })
}

/**
 * Compute overall card progress and per-milestone progress toward 3, 6, and 9 stamps.
 * @param {{ currentStamps: number, maxStamps: number, milestoneTargets: number[] }} params
 */
export function getMilestoneProgress({
  currentStamps,
  maxStamps,
  milestoneTargets,
}) {
  const clampedStamps = Math.max(0, Math.min(currentStamps, maxStamps))
  const sortedTargets = [...milestoneTargets].sort((a, b) => a - b)

  const nextMilestone =
    sortedTargets.find((target) => clampedStamps < target) ?? null
  const stampsToNextMilestone =
    nextMilestone !== null ? nextMilestone - clampedStamps : 0

  const overallPercent =
    maxStamps > 0 ? Math.round((clampedStamps / maxStamps) * 100) : 0

  const milestones = sortedTargets.map((target) => {
    const isUnlocked = clampedStamps >= target
    const stampsRemaining = Math.max(0, target - clampedStamps)
    const percent = Math.min(100, Math.round((clampedStamps / target) * 100))

    return {
      target,
      isUnlocked,
      stampsRemaining,
      percent,
    }
  })

  return {
    currentStamps: clampedStamps,
    maxStamps,
    nextMilestone,
    stampsToNextMilestone,
    overallPercent,
    milestones,
  }
}

/**
 * Compute locked/unlocked states for each reward based on current card stamps.
 * @param {{ rewards: Array, currentStamps: number }} params
 */
export function mapRewardsWithStatus({ rewards, currentStamps }) {
  return rewards.map((reward) => {
    const isUnlocked = currentStamps >= reward.stampsRequired
    const stampsRemaining = Math.max(0, reward.stampsRequired - currentStamps)

    return {
      ...reward,
      isUnlocked,
      stampsRemaining,
    }
  })
}
