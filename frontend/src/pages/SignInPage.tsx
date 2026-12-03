import { CAPTCHA_HEADER } from "../features/captcha/captcha.ts";
import { CaptchaNotice } from "../features/captcha/CaptchaNotice.tsx";
import { useCaptcha } from "../features/captcha/useCaptcha.ts";
import { SecondFactorStep } from "../features/auth/SecondFactorStep.tsx";
import { SocialAccess } from "../features/auth/SocialAccess.tsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type FormEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";

import type { SignInError } from "../api/generated";
import {
  readMeOptions,
  signInMutation,
} from "../api/generated/@tanstack/react-query.gen.ts";
import { Button } from "../components/ui/Button.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { SystemError } from "../components/ui/SystemError.tsx";
import { ROUTES } from "../config/routes.ts";
import { CONTACT_EMAIL, SITE_URL, pageTitle } from "../config/site.ts";
import { MESSAGES } from "../content/messages.ts";
import styles from "../features/auth/AccessScreen.module.css";
import { Field } from "../components/ui/Field.tsx";
import { rememberSession } from "../features/session/sessionHint.ts";
import { sessionNotice } from "../features/session/useSignOut.ts";
import {
  destinationAfterSignIn,
  SIGN_IN_FIELDS,
  SIGN_IN_MESSAGES,
  type SignInErrors,
  type SignInField,
  type SignInValues,
  toLoginRequest,
  validateSignIn,
} from "../features/auth/signIn.ts";

const EMPTY: SignInValues = { email: "", password: "" };
const TITLE_ID = "titulo-ingreso";

type FormProblem =
  | { kind: "invalidCredentials" }
  | { kind: "blocked"; detail?: string }
  | { kind: "tooManyAttempts" }
  | { kind: "unexpected"; requestId?: string };

// Igual que en el registro: si la red falla, el error no trae status y se revisa la forma.
function problemFrom(error: unknown): FormProblem | null {
  if (typeof error === "object" && error !== null && "status" in error) {
    const {
      status,
      detail,
      request_id: requestId,
    } = error as SignInError & { detail?: string };
    if (status === 401) return { kind: "invalidCredentials" };
    if (status === 403) return { kind: "blocked", detail };
    if (status === 429) return { kind: "tooManyAttempts" };
    if (status === 422) return null;
    return { kind: "unexpected", requestId };
  }
  return { kind: "unexpected" };
}

const SESSION_NOTICES = {
  device: "Cerró la sesión en este dispositivo.",
  everywhere:
    "Cerró la sesión en todos sus dispositivos. Para seguir, ingrese de nuevo.",
  expired: MESSAGES.sessionExpired,
} as const;

const GOOGLE_NOTICES: Record<string, string> = {
  "sin-vinculo":
    "Ya hay una cuenta con ese correo, pero no está vinculada a Google. Ingrese con su contraseña y vincule Google desde Mi cuenta.",
  bloqueada:
    "La cuenta vinculada está bloqueada. Comuníquese con soporte para revisar su acceso.",
  "sesion-vencida":
    "La sesión usada para vincular Google terminó. Ingrese de nuevo e inténtelo desde Mi cuenta.",
  error:
    "No pudimos comprobar la identidad con Google. Inténtelo de nuevo; no se hizo ningún cambio en su cuenta.",
};

// Ingresar (UI-008, HU-007): un panel en la columna de acceso (ADR-029). Mientras la API
// responde, el botón dice que trabaja; al entrar lleva a la pantalla de /app que la persona
// intentaba abrir (NAV-003). El mensaje de error es el mismo exista o no la cuenta (RN-026).
export function SignInPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<SignInValues>(EMPTY);
  const [errors, setErrors] = useState<SignInErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  // Llegar de Google con la cuenta protegida también cae en el segundo paso.
  const [challenge, setChallenge] = useState(
    () => new URLSearchParams(location.search).get("verificacion") === "2fa",
  );
  const fieldRefs = useRef<
    Partial<Record<SignInField, HTMLInputElement | null>>
  >({});
  const alertRef = useRef<HTMLDivElement>(null);
  const focusField = useRef<SignInField | null>(null);
  const [focusAttempt, setFocusAttempt] = useState(0);
  useLayoutEffect(() => {
    if (focusAttempt && focusField.current)
      fieldRefs.current[focusField.current]?.focus();
  }, [focusAttempt]);
  useEffect(() => {
    if (problem && problem.kind !== "invalidCredentials")
      alertRef.current?.focus();
  }, [problem]);

  // Quien acaba de cerrar la sesión o cuya sesión venció recibe el aviso aquí (HU-009).
  const notice = sessionNotice(location.state);
  const googleNotice =
    GOOGLE_NOTICES[new URLSearchParams(location.search).get("google") ?? ""];
  const accountClosed =
    new URLSearchParams(location.search).get("cuenta") === "cerrada";
  const destination = destinationAfterSignIn(
    (location.state as { from?: unknown } | null)?.from,
    ROUTES.app,
  );

  // Abre el espacio de trabajo tras un ingreso completo, con o sin segundo paso.
  async function finishSignIn() {
    // La contraseña no se queda en la memoria de la página.
    setValues((current) => ({ ...current, password: "" }));
    setSignedIn(true);
    rememberSession();
    queryClient.clear();
    let next = destination;
    if (destination === ROUTES.app) {
      try {
        const profile = await queryClient.fetchQuery({
          ...readMeOptions(),
          staleTime: 0,
        });
        if (profile.platform_admin) next = ROUTES.platform;
      } catch {
        // El marco del espacio de trabajo mostrará el error del perfil.
      }
    }
    await navigate(next, { replace: true });
  }

  const captcha = useCaptcha();
  const signIn = useMutation({
    ...signInMutation(),
    onSuccess: async (data) => {
      if (data && "two_factor_required" in data) {
        // La contraseña no se queda en la memoria de la página.
        setValues((current) => ({ ...current, password: "" }));
        setChallenge(true);
        return;
      }
      await finishSignIn();
    },
    onError: (error) => {
      const found = problemFrom(error);
      setProblem(found);
      if (found?.kind === "invalidCredentials") {
        // Se conserva el correo y se pide de nuevo la contraseña, que es lo que suele fallar.
        setValues((current) => ({ ...current, password: "" }));
        focusField.current = "password";
        setFocusAttempt((attempt) => attempt + 1);
        return;
      }
      if (found) return;
      if (typeof error === "object" && error !== null && "errors" in error) {
        const apiErrors = fieldErrorsFromApi(error.errors);
        setErrors(apiErrors);
        focusFirstError(apiErrors);
      }
    },
  });

  function focusFirstError(found: SignInErrors) {
    const first = SIGN_IN_FIELDS.find((field) => found[field]);
    if (first) {
      focusField.current = first;
      setFocusAttempt((attempt) => attempt + 1);
    }
  }

  function bind(field: SignInField) {
    return (input: HTMLInputElement | null) => {
      fieldRefs.current[field] = input;
    };
  }

  function update(field: SignInField, value: string) {
    const next = { ...values, [field]: value };
    setValues(next);
    if (submitted) setErrors(validateSignIn(next));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signIn.isPending || signedIn || captcha.waiting) return;
    setSubmitted(true);
    setProblem(null);
    const found = validateSignIn(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirstError(found);
      return;
    }
    // Cada envío gasta una verificación de persona; si aún no termina, se espera.
    void captcha
      .take()
      .then((token) =>
        signIn.mutate({
          body: toLoginRequest(values),
          headers: { [CAPTCHA_HEADER]: token },
        }),
      )
      .catch(() => undefined);
  }

  if (challenge) {
    return (
      <>
        <title>{pageTitle("Verificación en dos pasos")}</title>
        <meta name="robots" content="noindex" />
        <SecondFactorStep
          onDone={finishSignIn}
          onRestart={() => {
            setChallenge(false);
            void navigate(ROUTES.signIn, { replace: true });
          }}
        />
      </>
    );
  }

  return (
    <>
      <title>{pageTitle("Ingresar")}</title>
      <meta
        name="description"
        content="Ingrese a ALETHEIA con su correo y su contraseña para trabajar en sus casos."
      />
      <meta name="robots" content="noindex" />
      <link rel="canonical" href={`${SITE_URL}${ROUTES.signIn}`} />

      <div className={styles.screen}>
        <header className={styles.intro}>
          <h1 id={TITLE_ID} className={styles.title}>
            Ingrese a su cuenta
          </h1>
          <p className={styles.lead}>
            ¿Todavía no tiene cuenta?{" "}
            <Link to={ROUTES.signUp}>Crear una cuenta</Link>
          </p>
        </header>

        <form
          className={styles.form}
          noValidate
          onSubmit={handleSubmit}
          aria-labelledby={TITLE_ID}
        >
          {notice && !problem && (
            <Notice tone={notice === "expired" ? "info" : "success"}>
              {SESSION_NOTICES[notice]}
            </Notice>
          )}

          {googleNotice && !problem && (
            <Notice tone="info">{googleNotice}</Notice>
          )}

          {accountClosed && !problem && (
            <Notice tone="success">
              Su cuenta quedó cerrada y todas sus sesiones fueron revocadas. Los
              registros sujetos a conservación permanecen seudonimizados y
              protegidos.
            </Notice>
          )}

          {problem && (
            <div
              ref={alertRef}
              className={styles.alert}
              role="alert"
              tabIndex={-1}
            >
              <ProblemMessage problem={problem} />
            </div>
          )}

          <fieldset className={styles.fields}>
            <legend className="visually-hidden">Datos de acceso</legend>
            <Field
              ref={bind("email")}
              label="Correo electrónico"
              name="correo"
              type="email"
              autoComplete="username"
              inputMode="email"
              spellCheck={false}
              required
              maxLength={254}
              value={values.email}
              error={errors.email}
              onChange={(event) => update("email", event.target.value)}
            />
            <Field
              ref={bind("password")}
              label="Contraseña"
              name="contrasena"
              type="password"
              autoComplete="current-password"
              required
              value={values.password}
              error={errors.password}
              onChange={(event) => update("password", event.target.value)}
            />
            <Link to={ROUTES.forgotPassword} className={styles.forgot}>
              ¿Olvidó su contraseña?
            </Link>
          </fieldset>

          <div className={styles.submit}>
            <Button
              type="submit"
              block
              busy={signIn.isPending || signedIn || captcha.waiting}
              keepFocusWhileBusy
            >
              {signIn.isPending || signedIn ? "Ingresando" : "Ingresar"}
            </Button>
            <CaptchaNotice status={captcha.status} onRetry={captcha.retry} />
          </div>
        </form>
        <SocialAccess />
      </div>
    </>
  );
}

// Campo del formulario al que corresponde cada campo de la API, para mostrar ahí un 422.
function fieldErrorsFromApi(
  errors: ReadonlyArray<{ loc: ReadonlyArray<string | number> }>,
): SignInErrors {
  const result: SignInErrors = {};
  for (const error of errors) {
    const field = String(error.loc.at(-1));
    if (field === "email" || field === "password") {
      result[field] = SIGN_IN_MESSAGES[field];
    }
  }
  return result;
}

function ProblemMessage({ problem }: { problem: FormProblem }) {
  switch (problem.kind) {
    case "invalidCredentials":
      return <p>{SIGN_IN_MESSAGES.invalidCredentials}</p>;
    case "blocked":
      return (
        <p>
          {problem.detail ??
            `Esta cuenta está bloqueada. Para saber por qué y cómo desbloquearla, escríbanos a ${CONTACT_EMAIL}.`}
        </p>
      );
    case "tooManyAttempts":
      return <p>{MESSAGES.tooManyAttempts}</p>;
    case "unexpected":
      return <SystemError requestId={problem.requestId} />;
  }
}
