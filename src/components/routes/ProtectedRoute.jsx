import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import LoadingSpinner from '../common/LoadingSpinner'

function getHomePathForRole(role) {
  if (role === 'owner') return '/admin'
  if (role === 'staff') return '/staff'
  if (role === 'customer') return '/dashboard'
  return '/login'
}

/**
 * Route guard backed by Supabase Auth session and trusted database `profiles.role`.
 */
export default function ProtectedRoute({
  allowedRoles,
  redirectTo = '/login',
  children,
}) {
  const location = useLocation()
  const {
    isLoading,
    isAuthenticated,
    isEmailVerified,
    role,
    sessionExpired,
  } = useAuth()

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#FAF8F2] px-4">
        <LoadingSpinner size="lg" label="Verifying your session..." centered />
      </div>
    )
  }

  if (!isAuthenticated || !isEmailVerified) {
    return (
      <Navigate
        to={redirectTo}
        replace
        state={{
          from: location,
          sessionExpired,
          unverifiedEmail: isAuthenticated && !isEmailVerified,
        }}
      />
    )
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={getHomePathForRole(role)} replace />
  }

  return children ?? <Outlet />
}
