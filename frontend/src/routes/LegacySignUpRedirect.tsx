import { Navigate, useLocation } from "react-router";

import { ROUTES } from "../config/routes.ts";

/** La dirección anterior del registro con correo lleva al registro, con el plan que traía. */
export function LegacySignUpRedirect() {
  const { search } = useLocation();
  return <Navigate to={ROUTES.signUp + search} replace />;
}
