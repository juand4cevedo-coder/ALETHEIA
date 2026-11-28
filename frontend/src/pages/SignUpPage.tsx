import { type FormEvent, useRef, useState } from "react";
import { Link, useLocation } from "react-router";

import { ButtonLink } from "../components/ui/ButtonLink.tsx";
import { Field } from "../components/ui/Field.tsx";
import { CandadoIcon, CorreoIcon } from "../components/ui/icons.tsx";
import { LEGAL_VERSION } from "../config/legal.ts";
import { ROUTES } from "../config/routes.ts";
import { SITE_URL, TRIAL_DAYS, pageTitle } from "../config/site.ts";
import { AccountTypeChoice } from "../features/auth/AccountTypeChoice.tsx";
import { LegalConsent } from "../features/auth/LegalConsent.tsx";
import { SocialAccess } from "../features/auth/SocialAccess.tsx";
import type { AccountType } from "../features/auth/signUp.ts";
import { CATALOGO_PUBLICADO } from "../features/billing/published.ts";
import styles from "../features/auth/AccessScreen.module.css";

const TITLE_ID = "titulo-registro";

const GOOGLE_NOTICES: Record<string, string> = {
  "sin-cuenta":
    "Ese correo de Google todavía no tiene cuenta en ALETHEIA. Elija el tipo de cuenta, acepte los términos y créela aquí con Google.",
  "correo-en-uso":
    "Ya existe una cuenta con ese correo. Ingrese y vincule Google desde Mi cuenta.",
  "legal-cambio":
    "Los términos o la política de privacidad cambiaron. Recargue la página y revíselos antes de continuar.",
  limite:
    "Se hicieron varios intentos seguidos. Espere 15 minutos antes de volver a intentarlo.",
  error:
    "No pudimos comprobar la identidad con Google. Inténtelo de nuevo; no se creó ninguna cuenta.",
};

export function SignUpPage() {
  const location = useLocation();
  const [accountType, setAccountType] = useState<AccountType>("individual");
  const [organizationName, setOrganizationName] = useState("");
  const [acceptsLegalTerms, setAcceptsLegalTerms] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const organizationRef = useRef<HTMLInputElement>(null);
  const legalRef = useRef<HTMLInputElement>(null);
  const firm = accountType === "firm";
  const params = new URLSearchParams(location.search);
  const googleNotice = GOOGLE_NOTICES[params.get("google") ?? ""];
  // El plan que la persona miró en precios. El registro no cobra ni lo elige: solo lo recuerda.
  const chosenPlan = CATALOGO_PUBLICADO.find(
    (plan) => plan.code === params.get("plan") && plan.monthly_price_cop > 0,
  );
  const organizationError =
    submitted && firm && !organizationName.trim()
      ? "Escriba el nombre de su oficina o firma."
      : undefined;
  const legalError =
    submitted && !acceptsLegalTerms
      ? "Para abrir la cuenta debe aceptar los términos y autorizar el tratamiento de sus datos."
      : undefined;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    setSubmitted(true);
    if (firm && !organizationName.trim()) {
      event.preventDefault();
      organizationRef.current?.focus();
      return;
    }
    if (!acceptsLegalTerms) {
      event.preventDefault();
      legalRef.current?.focus();
    }
  }

  return (
    <>
      {/* La ficha de /registro es la del registro con correo; esta variante se enlaza desde ahí y
          su canónica apunta a la principal. */}
      <title>{pageTitle("Crear la cuenta con Google")}</title>
      <link rel="canonical" href={`${SITE_URL}${ROUTES.signUp}`} />

      <div className={styles.screen}>
        <header className={styles.intro}>
          <h1 id={TITLE_ID} className={styles.title}>
            Cree su cuenta con Google
          </h1>
          <p className={styles.lead}>
            ¿Ya tiene cuenta? <Link to={ROUTES.signIn}>Ingresar</Link>
          </p>
          {chosenPlan && (
            <p className={styles.lead}>
              Empieza con {TRIAL_DAYS} días gratis, sin tarjeta. Si al terminar
              quiere seguir con {chosenPlan.name}, lo paga desde Plan y
              facturación; nada se cobra solo.
            </p>
          )}
        </header>

        {googleNotice && (
          <div className={styles.alert} role="alert">
            <p>{googleNotice}</p>
          </div>
        )}

        <form
          className={styles.form}
          method="post"
          action="/api/v1/auth/google/register"
          noValidate
          onSubmit={handleSubmit}
          aria-labelledby={TITLE_ID}
        >
          <AccountTypeChoice
            name="account_type"
            value={accountType}
            onChange={(value) => {
              setAccountType(value);
              setSubmitted(false);
              if (value === "individual") setOrganizationName("");
            }}
          />

          {firm && (
            <div className={styles.appear}>
              <Field
                ref={organizationRef}
                label="Nombre de la oficina o firma"
                name="organization_name"
                autoComplete="organization"
                required
                maxLength={120}
                value={organizationName}
                error={organizationError}
                onChange={(event) => setOrganizationName(event.target.value)}
              />
            </div>
          )}

          <input type="hidden" name="legal_version" value={LEGAL_VERSION} />
          <div className={styles.terms}>
            <LegalConsent
              ref={legalRef}
              checked={acceptsLegalTerms}
              error={legalError}
              onChange={(event) => setAcceptsLegalTerms(event.target.checked)}
            />
          </div>

          <div className={styles.submit}>
            <SocialAccess mode="register" />
            <p className={styles.trialHint}>
              Empieza con {TRIAL_DAYS} días de prueba, sin tarjeta de crédito.
            </p>
            <p className={styles.googleNote}>
              <CandadoIcon size={14} aria-hidden="true" />
              Google solo nos comparte su nombre y su correo verificado; nunca
              su contraseña.
            </p>
          </div>
        </form>
        {/* El correo es un camino tan válido como Google: va con el mismo peso, no como un
            enlace al pie. Conserva el plan elegido en la dirección. */}
        <div className={styles.or} aria-hidden="true">
          <span>o</span>
        </div>
        <div className={styles.wide}>
          <ButtonLink to={ROUTES.signUp + location.search} variant="secondary">
            <CorreoIcon size={18} aria-hidden="true" />
            Crear la cuenta con correo y contraseña
          </ButtonLink>
        </div>
      </div>
    </>
  );
}
