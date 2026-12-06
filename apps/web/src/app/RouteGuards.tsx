import { Navigate, Outlet } from 'react-router-dom';
import { useSession } from '../api/session';
import { EmailGate } from '../features/session/EmailGate';

/** Signed-out visitors go to the email gate. */
export function RequireSession() {
  const { isSignedIn } = useSession();
  return isSignedIn ? <Outlet /> : <Navigate to="/" replace />;
}

/** `/` shows the email gate, or sends signed-in customers to the catalogue. */
export function HomeRoute() {
  const { isSignedIn } = useSession();
  return isSignedIn ? <Navigate to="/products" replace /> : <EmailGate />;
}
