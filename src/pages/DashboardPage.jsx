import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  Award,
  CheckCircle2,
  Clock,
  Gift,
  LogOut,
  Mail,
  MapPin,
  Phone,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Stamp,
  User,
  XCircle,
} from 'lucide-react'
import { BRAND_CONFIG } from '../config/brand'
import StatusBadge from '../components/admin/StatusBadge'
import EmptyState from '../components/common/EmptyState'
import ErrorMessage from '../components/common/ErrorMessage'
import LoadingSpinner from '../components/common/LoadingSpinner'
import Modal from '../components/common/Modal'
import ProgressIndicator from '../components/dashboard/ProgressIndicator'
import PurchaseCard from '../components/dashboard/PurchaseCard'
import QrCodeGraphic from '../components/loyalty/QrCodeGraphic'
import RewardCard from '../components/loyalty/RewardCard'
import StampCard from '../components/loyalty/StampCard'
import { useAuth } from '../hooks/useAuth'
import {
  fetchMyLoyaltyPassport,
  formatDisplayDate,
  requestRewardRedemption,
  subscribeToMyLoyaltyUpdates,
} from '../services/customerLoyaltyService'
import {
  cancelPendingRedemption,
  getOrIssueCustomerIdQr,
  regenerateRedemptionQr,
} from '../services/qrService'

export default function DashboardPage() {
  const { customer, onLogout } = useOutletContext()
  const { user } = useAuth()

  const [passport, setPassport] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [idQrData, setIdQrData] = useState(null)
  const [idQrError, setIdQrError] = useState('')
  const [isRefreshingIdQr, setIsRefreshingIdQr] = useState(false)
  const [idQrModalOpen, setIdQrModalOpen] = useState(false)
  const [selectedReward, setSelectedReward] = useState(null)
  const [claimNotes, setClaimNotes] = useState('')
  const [isSubmittingClaim, setIsSubmittingClaim] = useState(false)
  const [claimError, setClaimError] = useState('')
  const [claimSuccess, setClaimSuccess] = useState(null)
  const [activeQrPass, setActiveQrPass] = useState(null)
  const [qrActionError, setQrActionError] = useState('')
  const [isMutatingQrPass, setIsMutatingQrPass] = useState(false)

  const reloadPassport = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setIsRefreshing(true)
    } else {
      setIsLoading(true)
    }
    setErrorMessage('')

    try {
      const data = await fetchMyLoyaltyPassport()
      setPassport(data)
    } catch (err) {
      setErrorMessage(
        err?.message || 'Unable to load your Gift Club Passport right now.'
      )
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [])

  // Initial load & live real-time subscription on stamps / customer_rewards / redemptions
  useEffect(() => {
    if (!user?.id) return undefined

    let active = true
    Promise.all([
      fetchMyLoyaltyPassport(),
      getOrIssueCustomerIdQr().catch((err) => {
        if (active) {
          setIdQrError(err?.message || 'Unable to load member QR pass.')
        }
        return null
      }),
    ])
      .then(([data, qrData]) => {
        if (active) {
          setPassport(data)
          if (qrData) {
            setIdQrData(qrData)
            setIdQrError('')
          }
          setErrorMessage('')
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMessage(
            err?.message || 'Unable to load your Gift Club Passport right now.'
          )
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    const unsubscribeRealtime = subscribeToMyLoyaltyUpdates({
      customerId: user.id,
      onUpdate: () => {
        if (active) {
          reloadPassport({ silent: true })
        }
      },
    })

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && active) {
        reloadPassport({ silent: true })
      }
    }

    window.addEventListener('focus', handleVisibilityOrFocus)
    document.addEventListener('visibilitychange', handleVisibilityOrFocus)

    return () => {
      active = false
      unsubscribeRealtime()
      window.removeEventListener('focus', handleVisibilityOrFocus)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
    }
  }, [user?.id, reloadPassport])

  if (isLoading && !passport) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <LoadingSpinner
          size="lg"
          label={`Loading your ${BRAND_CONFIG.loyaltyCardName}...`}
          centered
        />
      </div>
    )
  }

  if (errorMessage && !passport) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <ErrorMessage
          title="Could not load Gift Club Passport"
          message={errorMessage}
          onRetry={() => reloadPassport({ silent: false })}
          retryLabel="Retry"
        />
      </div>
    )
  }

  const totalValidStamps = passport?.totalValidStamps ?? 0
  const cardStamps = passport?.cardStamps ?? 0
  const maxStamps = passport?.maxStamps ?? 9
  const overallPercent = passport?.overallPercent ?? 0
  const nextMilestone = passport?.nextMilestone ?? null
  const stampsToNextMilestone = passport?.stampsToNextMilestone ?? 0
  const slots = passport?.slots ?? []
  const stamps = passport?.stamps ?? []
  const milestones = passport?.milestones ?? []
  const purchases = passport?.purchases ?? []
  const redemptions = passport?.redemptions ?? []

  const availableCount = milestones.filter((r) => r.isAvailableToClaim).length
  const pendingCount = milestones.filter((r) => r.isPending).length
  const unlockedCount = milestones.filter((r) => r.isUnlocked).length
  const lockedCount = milestones.length - unlockedCount

  const handleOpenClaimModal = (reward) => {
    setClaimError('')
    setClaimNotes('')
    setSelectedReward(reward)
  }

  const handleCloseClaimModal = () => {
    if (isSubmittingClaim) {
      return
    }
    setSelectedReward(null)
    setClaimNotes('')
    setClaimError('')
  }

  const handleConfirmClaim = async (event) => {
    event.preventDefault()
    if (!selectedReward?.customerRewardId || isSubmittingClaim) {
      return
    }

    setIsSubmittingClaim(true)
    setClaimError('')
    setClaimSuccess(null)

    try {
      const result = await requestRewardRedemption({
        customerRewardId: selectedReward.customerRewardId,
        notes: claimNotes,
      })
      const capturedReward = selectedReward
      setSelectedReward(null)
      setClaimNotes('')
      setClaimSuccess(result)
      setQrActionError('')
      setActiveQrPass({
        redemptionId: result.redemptionId,
        rewardTitle: result.rewardTitle,
        milestoneStamps: result.milestoneStamps,
        voucherCode: result.voucherCode,
        redemptionRef: result.redemptionRef,
        qrPayload: result.qrPayload,
        qrExpiresAt: result.qrExpiresAt,
        isQrExpired: false,
        imageUrl: capturedReward.imageUrl || '',
      })
      await reloadPassport({ silent: true })
    } catch (err) {
      setClaimError(
        err?.message ||
          'Unable to submit your gift selection right now. Please try again.'
      )
    } finally {
      setIsSubmittingClaim(false)
    }
  }

  const handleRefreshIdQr = async () => {
    if (isRefreshingIdQr) return
    setIsRefreshingIdQr(true)
    setIdQrError('')
    try {
      const next = await getOrIssueCustomerIdQr({ forceRefresh: true })
      setIdQrData(next)
    } catch (err) {
      setIdQrError(err?.message || 'Unable to refresh member QR code.')
    } finally {
      setIsRefreshingIdQr(false)
    }
  }

  const handleOpenQrPass = (source) => {
    if (!source?.redemptionId || !source?.qrPayload) return
    setQrActionError('')
    setActiveQrPass({
      redemptionId: source.redemptionId || source.id,
      rewardTitle: source.title || source.rewardTitle,
      milestoneStamps: source.stampsRequired || source.stampsUsed,
      voucherCode: source.voucherCode,
      redemptionRef: source.redemptionRef,
      qrPayload: source.qrPayload,
      qrExpiresAt: source.qrExpiresAt,
      isQrExpired: Boolean(source.isQrExpired),
      imageUrl: source.imageUrl || '',
    })
  }

  const handleRegenerateQrPass = async () => {
    if (!activeQrPass?.redemptionId || isMutatingQrPass) return
    setIsMutatingQrPass(true)
    setQrActionError('')
    try {
      const refreshed = await regenerateRedemptionQr({
        redemptionId: activeQrPass.redemptionId,
      })
      setActiveQrPass((prev) =>
        prev
          ? {
              ...prev,
              redemptionRef: refreshed.redemptionRef,
              qrPayload: refreshed.qrPayload,
              qrExpiresAt: refreshed.qrExpiresAt,
              isQrExpired: false,
            }
          : prev
      )
      await reloadPassport({ silent: true })
    } catch (err) {
      setQrActionError(err?.message || 'Unable to regenerate QR code.')
    } finally {
      setIsMutatingQrPass(false)
    }
  }

  const handleCancelQrPass = async () => {
    if (!activeQrPass?.redemptionId || isMutatingQrPass) return
    setIsMutatingQrPass(true)
    setQrActionError('')
    try {
      await cancelPendingRedemption({
        redemptionId: activeQrPass.redemptionId,
        reason: 'Cancelled by customer from dashboard',
      })
      setActiveQrPass(null)
      setClaimSuccess(null)
      await reloadPassport({ silent: true })
    } catch (err) {
      setQrActionError(err?.message || 'Unable to cancel this claim request.')
    } finally {
      setIsMutatingQrPass(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      {errorMessage && (
        <ErrorMessage
          message={errorMessage}
          onRetry={() => reloadPassport({ silent: true })}
        />
      )}

      {/* Overview / Welcome Banner */}
      <section
        id="overview"
        className="scroll-mt-20 rounded-3xl border border-[#D4AF37]/30 bg-white p-6 shadow-2xs sm:p-8"
      >
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/50 bg-[#11121B] px-3 py-1 text-xs font-semibold text-[#D4AF37]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {BRAND_CONFIG.loyaltyProgramName}
              </span>
              <button
                type="button"
                onClick={() => reloadPassport({ silent: true })}
                disabled={isRefreshing}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/15 bg-[#FAF8F2] px-3 py-1 text-xs font-medium text-[#242424] hover:bg-[#f2ede0] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isRefreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {isRefreshing ? 'Refreshing...' : 'Refresh Passport'}
              </button>
            </div>
            <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#11121B]">
              Welcome back, {customer.fullName}
            </h1>
            <p className="mt-1.5 text-sm text-[#777777]">
              Passport ID:{' '}
              <span className="rounded-md bg-[#FAF8F2] px-2 py-0.5 font-mono text-xs font-semibold text-[#11121B] ring-1 ring-[#D4AF37]/40">
                {passport?.memberCode || customer.id}
              </span>
              {customer.memberSince
                ? ` • Member since ${customer.memberSince}`
                : ''}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:flex sm:items-center">
            <div className="rounded-2xl border border-[#D4AF37]/30 bg-[#FAF8F2] px-4 py-3">
              <p className="flex items-center gap-1.5 text-xs text-[#777777]">
                <Stamp className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                Total Valid Stamps
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-[#11121B]">
                {totalValidStamps}{' '}
                {totalValidStamps === 1 ? 'Stamp' : 'Stamps'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#D4AF37]/30 bg-[#FAF8F2] px-4 py-3">
              <p className="flex items-center gap-1.5 text-xs text-[#777777]">
                <Gift className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                Rewards Unlocked
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-[#11121B]">
                {unlockedCount} / {milestones.length}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIdQrModalOpen(true)}
              className="col-span-2 flex items-center justify-between gap-3 rounded-2xl border border-[#D4AF37] bg-[#11121B] px-4 py-3 text-left text-white transition-colors hover:bg-[#1E2030] sm:col-span-1"
            >
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37]">
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  Showroom ID QR
                </p>
                <p className="mt-0.5 text-[11px] text-[#FAF8F2]/80">
                  {idQrData ? 'Tap to show pass' : 'Load member QR'}
                </p>
              </div>
              <QrCode className="h-7 w-7 shrink-0 text-[#D4AF37]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Digital Gift Club Passport + Milestone Progress */}
      <section
        id="stamp-card"
        className="grid scroll-mt-20 items-start gap-6 lg:grid-cols-12"
      >
        <div className="min-w-0 lg:col-span-7">
          <StampCard
            variant="member"
            slots={slots}
            stamps={stamps}
            milestones={milestones}
            currentStamps={cardStamps}
            totalValidStamps={totalValidStamps}
            totalSlots={maxStamps}
            customerId={passport?.memberCode || customer.id}
            nextMilestone={nextMilestone}
            stampsToNextMilestone={stampsToNextMilestone}
          />
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-5">
          <ProgressIndicator
            currentStamps={cardStamps}
            maxStamps={maxStamps}
            overallPercent={overallPercent}
            nextMilestone={nextMilestone}
            stampsToNextMilestone={stampsToNextMilestone}
            milestones={milestones}
          />

          <div className="rounded-3xl border border-[#11121B]/10 bg-white p-6 shadow-2xs">
            <h2 className="text-base font-semibold text-[#11121B]">
              How Your {BRAND_CONFIG.loyaltyCardName} Works
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#777777]">
              Share your Passport ID{' '}
              <span className="font-mono font-semibold text-[#11121B]">
                {passport?.memberCode || customer.id}
              </span>{' '}
              at the {BRAND_CONFIG.shopName} billing counter on ₹1,000+ bills.
              Verified stamps unlock GIFT (3), SUPER GIFT (6), and PREMIUM GIFT
              (9).
            </p>
          </div>
        </div>
      </section>

      {/* Locked and Unlocked Gift Cards */}
      <section id="rewards" className="scroll-mt-20 space-y-5">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B] sm:text-3xl">
            Your Gift Milestones
          </h2>
          <p className="mt-1 text-sm text-[#777777]">
            {availableCount} ready to claim &bull; {pendingCount} pending pickup
            &bull; {lockedCount} upcoming
          </p>
        </div>

        {claimSuccess && (
          <div
            role="status"
            className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
          >
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Pending Pickup Request Submitted: {claimSuccess.rewardTitle}
                </p>
                <p className="mt-0.5 text-xs text-amber-800">
                  Your claim request for voucher{' '}
                  <span className="font-mono font-semibold">
                    {claimSuccess.voucherCode}
                  </span>{' '}
                  is now <strong>Pending Pickup</strong>. It will be marked
                  redeemed only after {BRAND_CONFIG.shopName} showroom staff
                  completes verification at handover.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setClaimSuccess(null)}
              className="text-xs font-semibold text-amber-900 underline-offset-2 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {claimError && !selectedReward && (
          <ErrorMessage
            title="Gift selection could not be completed"
            message={claimError}
          />
        )}

        {milestones.length === 0 ? (
          <EmptyState
            icon={Gift}
            title="No active reward milestones"
            description="Showroom milestone rewards are currently being configured."
          />
        ) : (
          <div className="grid gap-6 md:grid-cols-3">
            {milestones.map((reward) => (
              <RewardCard
                key={reward.id}
                tier={reward.tier}
                stampsRequired={reward.stampsRequired}
                title={reward.title}
                description={reward.description}
                imageUrl={reward.imageUrl}
                isUnlocked={reward.isUnlocked}
                isPending={reward.isPending}
                isRedeemed={reward.isRedeemed}
                availabilityLabel={reward.availabilityLabel}
                stampsRemaining={reward.stampsRemaining}
                voucherCode={reward.voucherCode}
                validityNote={reward.validityNote}
                actionSlot={
                  reward.isAvailableToClaim ? (
                    <button
                      type="button"
                      onClick={() => handleOpenClaimModal(reward)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#11121B] px-4 py-2.5 text-xs font-semibold text-[#D4AF37] transition-colors hover:bg-[#1E2030]"
                    >
                      <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                      Select Gift to Claim
                    </button>
                  ) : reward.isPending ? (
                    <div className="space-y-2">
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        {reward.isQrExpired ? (
                          <span className="font-semibold text-rose-700">
                            Pickup QR expired — tap below to generate a fresh QR.
                          </span>
                        ) : (
                          <>
                            Voucher{' '}
                            <span className="font-mono font-semibold">
                              {reward.voucherCode}
                            </span>{' '}
                            reserved &mdash; present pickup QR at showroom desk.
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenQrPass(reward)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030]"
                      >
                        <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                        {reward.isQrExpired ? 'Refresh Expired QR' : 'Show Pickup QR Pass'}
                      </button>
                    </div>
                  ) : reward.isRedeemed ? (
                    <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Gift Claimed &amp; Redeemed
                    </div>
                  ) : reward.isUnlocked ? (
                    <div className="rounded-xl border border-[#11121B]/10 bg-[#FAF8F2] px-3 py-2 text-xs font-medium text-[#777777]">
                      Temporarily unavailable ({reward.availableStock} left in stock)
                    </div>
                  ) : null
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Recent Purchase History & Reward Redemption History */}
      <div className="grid gap-8 lg:grid-cols-12">
        <section
          id="purchases"
          className="min-w-0 scroll-mt-20 space-y-4 lg:col-span-7"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Receipt className="h-5 w-5 text-[#11121B]" aria-hidden="true" />
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
                Recent Purchase History
              </h2>
            </div>
            <span className="text-xs font-medium text-[#777777]">
              {purchases.length} {purchases.length === 1 ? 'bill' : 'bills'}
            </span>
          </div>

          {purchases.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No purchases recorded yet"
              description={`Your verified ${BRAND_CONFIG.shopName} showroom bills and stamp receipts will appear here after billing.`}
            />
          ) : (
            <div className="space-y-3">
              {purchases.map((purchase) => (
                <PurchaseCard key={purchase.id} purchase={purchase} />
              ))}
            </div>
          )}
        </section>

        <section
          id="redemptions"
          className="min-w-0 scroll-mt-20 space-y-4 lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Award className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
                Gift Redemption History
              </h2>
            </div>
            <span className="text-xs font-medium text-[#777777]">
              {redemptions.length} total
            </span>
          </div>

          {redemptions.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No gifts redeemed yet"
              description="Once you unlock a 3, 6, or 9 stamp milestone and claim it at the showroom counter, your redemption record will appear here."
            />
          ) : (
            <div className="space-y-3">
              {redemptions.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-[#11121B]/10 bg-white p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-sm font-semibold text-[#11121B]">
                      {item.rewardTitle}
                    </h3>
                    <StatusBadge status={item.status} />
                  </div>
                  <p className="mt-1.5 text-xs text-[#777777]">{item.notes}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#11121B]/10 pt-3 text-xs text-[#777777]">
                    <span>
                      {item.displayDate} &bull; {item.stampsUsed} Stamps
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-medium text-[#11121B]">
                        {item.voucherCode}
                      </span>
                      {item.rawStatus === 'pending' && item.qrPayload && (
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenQrPass({
                              ...item,
                              redemptionId: item.id,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-[#11121B] px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#1E2030]"
                        >
                          <QrCode className="h-3 w-3" aria-hidden="true" />
                          QR
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Profile Section & Logout */}
      <section
        id="profile"
        className="scroll-mt-20 rounded-3xl border border-[#D4AF37]/30 bg-white p-6 shadow-2xs sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#11121B]/10 pb-5">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#11121B] text-[#D4AF37]">
              <User className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
                Customer Profile
              </h2>
              <p className="text-xs text-[#777777]">
                {BRAND_CONFIG.loyaltyProgramName} membership details
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 sm:text-sm"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Logout
          </button>
        </div>

        <dl className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-[#FAF8F2] p-4">
            <dt className="text-xs text-[#777777]">Full Name</dt>
            <dd className="mt-1 text-sm font-semibold text-[#11121B]">
              {customer.fullName}
            </dd>
          </div>

          <div className="rounded-2xl bg-[#FAF8F2] p-4">
            <dt className="text-xs text-[#777777]">Passport ID</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-[#11121B]">
              {passport?.memberCode || customer.id}
            </dd>
          </div>

          <div className="min-w-0 rounded-2xl bg-[#FAF8F2] p-4">
            <dt className="flex items-center gap-1.5 text-xs text-[#777777]">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Email Address
            </dt>
            <dd className="mt-1 break-all text-sm font-medium text-[#11121B]">
              {customer.email}
            </dd>
          </div>

          <div className="rounded-2xl bg-[#FAF8F2] p-4">
            <dt className="flex items-center gap-1.5 text-xs text-[#777777]">
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Mobile Number
            </dt>
            <dd className="mt-1 text-sm font-medium text-[#11121B]">
              {customer.mobileNumber}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#777777]">
          <MapPin className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
          <span>Showroom: {customer.preferredStore}</span>
        </div>
      </section>

      <Modal
        isOpen={Boolean(selectedReward)}
        title="Confirm Reward Selection"
        subtitle={
          selectedReward
            ? `${selectedReward.stampsRequired}-Stamp Milestone • ${selectedReward.tier}`
            : ''
        }
        onClose={handleCloseClaimModal}
      >
        {selectedReward && (
          <form onSubmit={handleConfirmClaim} className="space-y-4">
            <div className="flex items-start gap-4 rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F2] p-4">
              {selectedReward.imageUrl ? (
                <img
                  src={selectedReward.imageUrl}
                  alt={selectedReward.title}
                  className="h-16 w-16 shrink-0 rounded-xl border border-[#D4AF37]/50 object-cover"
                />
              ) : (
                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[#11121B] font-display text-lg font-bold text-[#D4AF37]">
                  {selectedReward.stampsRequired}
                </span>
              )}
              <div className="min-w-0">
                <h3 className="font-display text-lg font-semibold text-[#11121B]">
                  {selectedReward.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#777777]">
                  {selectedReward.description}
                </p>
                <p className="mt-2 text-xs font-medium text-[#11121B]">
                  Voucher Code:{' '}
                  <span className="font-mono font-semibold">
                    {selectedReward.voucherCode}
                  </span>
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Submitting this selection creates a{' '}
              <strong>Pending Pickup</strong> request for your voucher. Your gift
              will <strong>not</strong> be marked redeemed until showroom staff
              verifies and hands it over.
            </div>

            <div>
              <label
                htmlFor="claim-notes"
                className="block text-xs font-semibold uppercase tracking-wider text-[#11121B]"
              >
                Preferred Pickup Note (Optional)
              </label>
              <textarea
                id="claim-notes"
                rows={2}
                maxLength={240}
                value={claimNotes}
                onChange={(e) => setClaimNotes(e.target.value)}
                disabled={isSubmittingClaim}
                placeholder="e.g., Collecting this Saturday afternoon"
                className="mt-1.5 w-full rounded-xl border border-[#11121B]/15 bg-white px-3 py-2 text-sm text-[#11121B] focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>

            {claimError && (
              <ErrorMessage
                title="Unable to submit claim"
                message={claimError}
              />
            )}

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleCloseClaimModal}
                disabled={isSubmittingClaim}
                className="rounded-full border border-[#11121B]/20 px-4 py-2 text-xs font-semibold text-[#11121B] hover:bg-[#FAF8F2] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingClaim}
                className="inline-flex items-center gap-2 rounded-full bg-[#11121B] px-5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030] disabled:opacity-60"
              >
                {isSubmittingClaim ? (
                  <>
                    <LoadingSpinner size="sm" />
                    Submitting Request...
                  </>
                ) : (
                  'Confirm Selection'
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Customer Non-Secret Identification QR Pass Modal */}
      <Modal
        isOpen={idQrModalOpen}
        title="Showroom Identification QR"
        subtitle={`Member ID ${passport?.memberCode || customer.id}`}
        onClose={() => setIdQrModalOpen(false)}
      >
        <div className="flex flex-col items-center space-y-4 text-center">
          <QrCodeGraphic
            value={idQrData?.qrPayload}
            size={210}
            alt="Customer showroom identification QR code"
          />

          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#11121B]">
              Short-Lived Counter Identification Token
            </p>
            <p className="font-mono text-xs text-[#777777]">
              {idQrData?.token || 'Generating token...'}
            </p>
            {idQrData?.expiresAt && (
              <p className="text-[11px] text-[#777777]">
                Valid until{' '}
                {new Date(idQrData.expiresAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#FAF8F2] p-3 text-left text-xs text-[#242424]">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
              aria-hidden="true"
            />
            <span>
              For your privacy, this QR contains only a rotating temporary
              reference &mdash; never your phone number, email, or sign-in
              credentials. Only signed-in {BRAND_CONFIG.shopName} staff can
              look up your pass.
            </span>
          </div>

          {idQrError && (
            <ErrorMessage
              title="Unable to issue QR pass"
              message={idQrError}
              className="w-full text-left"
            />
          )}

          <button
            type="button"
            onClick={handleRefreshIdQr}
            disabled={isRefreshingIdQr}
            className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshingIdQr ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {isRefreshingIdQr ? 'Refreshing Pass...' : 'Refresh QR Pass'}
          </button>
        </div>
      </Modal>

      {/* Pending Gift Redemption QR Pass Modal */}
      <Modal
        isOpen={Boolean(activeQrPass)}
        title="Gift Redemption QR Pass"
        subtitle={
          activeQrPass
            ? `${activeQrPass.rewardTitle} • ${activeQrPass.milestoneStamps} Stamps`
            : ''
        }
        onClose={() => {
          if (!isMutatingQrPass) {
            setActiveQrPass(null)
            setQrActionError('')
          }
        }}
      >
        {activeQrPass && (
          <div className="flex flex-col items-center space-y-4 text-center">
            <QrCodeGraphic
              value={activeQrPass.qrPayload}
              size={210}
              alt={`Redemption QR for ${activeQrPass.rewardTitle}`}
            />

            <div className="w-full space-y-1.5 rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F2] p-3.5 text-left text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#777777]">Voucher Code</span>
                <span className="font-mono font-semibold text-[#11121B]">
                  {activeQrPass.voucherCode}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#777777]">Secure QR Reference</span>
                <span className="break-all font-mono text-[11px] font-medium text-[#11121B]">
                  {activeQrPass.redemptionRef}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#777777]">QR Expiry</span>
                <span
                  className={`font-medium ${
                    activeQrPass.isQrExpired
                      ? 'text-rose-700'
                      : 'text-[#11121B]'
                  }`}
                >
                  {activeQrPass.isQrExpired
                    ? 'Expired — regenerate below'
                    : activeQrPass.qrExpiresAt
                      ? formatDisplayDate(activeQrPass.qrExpiresAt)
                      : 'Valid until showroom handover'}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-xs text-amber-900">
              Show this QR code to showroom staff at pickup. It can be redeemed{' '}
              <strong>once</strong> and stays{' '}
              <strong>Pending Pickup</strong> until staff completes the handover.
            </div>

            {qrActionError && (
              <ErrorMessage
                title="QR action failed"
                message={qrActionError}
                className="w-full text-left"
              />
            )}

            <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-[#11121B]/10 pt-3">
              <button
                type="button"
                onClick={handleCancelQrPass}
                disabled={isMutatingQrPass}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel Request
              </button>

              <button
                type="button"
                onClick={handleRegenerateQrPass}
                disabled={isMutatingQrPass}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#11121B] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isMutatingQrPass ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {isMutatingQrPass ? 'Updating...' : 'Regenerate QR'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
