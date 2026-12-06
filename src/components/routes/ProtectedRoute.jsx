import { Navigate, Outlet, useLocation } from 'react-router-dom'
import LoadingSpinner from '../common/LoadingSpinner'

/**
 * Route guard wrapper prepared for Supabase authentication and role checks.
 * Currently defaults `isAllowed` to true so mock UI preview routes remain accessible
 * until live session verification is integrated.
 */
export default function ProtectedRoute({
  isAllowed = true,
  isLoading = false,
  redirectTo = '/login',
  children,
}) {
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4">
        <LoadingSpinner size="lg" label="Checking access..." centered />
      </div>
    )
  }

  if (!isAllowed) {
    return <Navigate to={redirectTo} replace state={{ from: location }} />
  }

  return children ?? <Outlet />
}
