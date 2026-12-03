import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";

import { formatBytes } from "../features/billing/format.ts";

import {
  acceptPortalNoticeMutation,
  renewPortalLinkMutation,
  sendPortalMessageMutation,
  viewPortalMutation,
} from "../api/generated/@tanstack/react-query.gen.ts";
import type { PortalView } from "../api/generated/index.ts";
import { Button } from "../components/ui/Button.tsx";
import { Field } from "../components/ui/Field.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { CirculoVistoIcon, VinculoIcon } from "../components/ui/icons.tsx";
import { SystemError } from "../components/ui/SystemError.tsx";
import { legalRoute } from "../config/routes.ts";
import { CONTACT_EMAIL, pageTitle } from "../config/site.ts";
import { MESSAGES } from "../content/messages.ts";
import styles from "../features/auth/AccessScreen.module.css";
import { apiProblem } from "../features/auth/apiProblem.ts";
import { tokenFromHash } from "../features/auth/linkToken.ts";
import portal from "./ClientPortalPage.module.css";

const TITLE_ID = "titulo-portal-cliente";

type Problem =
  | { kind: "gone" }
  | { kind: "tooManyAttempts" }
  | { kind: "system"; requestId?: string };

function colombianDate(value: string): string {
  return new Date(value).toLocaleString("es-CO", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Bogota",
  });
}

// Portal del cliente (ADR-054). El cliente llega con el enlace de su correo, sin cuenta. Antes de
// ver su caso acepta un aviso sobre sus datos; después ve el título, el estado y los avisos que
// el despacho le publicó. El token se queda en la dirección (el navegador nunca envía el
// fragmento al servidor) para que recargar la página no lo bote del portal.
export function ClientPortalPage() {
  const location = useLocation();
  const token = tokenFromHash(location.hash);
  return <ClientPortalVisit key={token} token={token} />;
}

function ClientPortalVisit({ token }: { token: string | null }) {
  const [data, setData] = useState<PortalView | null>(null);
  const [problem, setProblem] = useState<Problem | null>(
    token ? null : { kind: "gone" },
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const requested = useRef(false);
  const sending = useRef(false);

  function fail(failure: unknown) {
    const { status, requestId } = apiProblem(failure);
    if (status === 404) setProblem({ kind: "gone" });
    else if (status === 429) setProblem({ kind: "tooManyAttempts" });
    else setProblem({ kind: "system", requestId });
  }

  const view = useMutation({
    ...viewPortalMutation(),
    onSuccess: (result) => {
      setProblem(null);
      setData(result);
    },
    onError: fail,
  });
  const accept = useMutation({
    ...acceptPortalNoticeMutation(),
    onSuccess: async () => {
      if (token)
        await view.mutateAsync({ body: { token } }).catch(() => undefined);
    },
    onError: (error) => {
      if (apiProblem(error).status === 404) fail(error);
    },
  });

  const [text, setText] = useState("");
  const [sendError, setSendError] = useState("");
  const [sendStatus, setSendStatus] = useState("");
  const [sendUnconfirmed, setSendUnconfirmed] = useState(false);
  const checkMessages = useMutation({
    ...viewPortalMutation(),
    onSuccess: (result) => {
      if (result.notice_accepted && result.case_status === "open")
        submitRef.current?.focus();
      else headingRef.current?.focus();
      setData(result);
      setSendError("");
      setSendUnconfirmed(false);
      setSendStatus(
        "Lista de mensajes actualizada. Revise si su mensaje aparece antes de enviarlo de nuevo.",
      );
    },
    onError: (failure) => {
      if (apiProblem(failure).status === 404) fail(failure);
      else
        setSendError(
          "No pudimos actualizar la lista. Vuelva a consultarla antes de enviar el mensaje de nuevo.",
        );
    },
  });
  const send = useMutation({
    ...sendPortalMessageMutation(),
    onSuccess: (message) => {
      setText("");
      setSendError("");
      setSendUnconfirmed(false);
      setSendStatus("Mensaje enviado al despacho.");
      setData((current) =>
        current
          ? { ...current, messages: [message, ...current.messages] }
          : current,
      );
    },
    onError: (failure) => {
      const { status } = apiProblem(failure);
      if (status === 404) setProblem({ kind: "gone" });
      else if (status === 429)
        setSendError(
          "Envió muchos mensajes seguidos. Espere unos minutos para escribir otro.",
        );
      else if (status === 409) setSendError("Este caso ya no recibe mensajes.");
      else {
        setSendUnconfirmed(true);
        setSendError(
          "No recibimos confirmación. Revise sus mensajes antes de enviarlo de nuevo.",
        );
      }
    },
    onSettled: () => {
      sending.current = false;
    },
  });

  const renew = useMutation({
    ...renewPortalLinkMutation(),
  });

  const { mutate: load } = view;
  useEffect(() => {
    if (!token || requested.current) return;
    requested.current = true;
    load({ body: { token } });
  }, [token, load]);

  const stage =
    problem?.kind ??
    (data ? (data.notice_accepted ? "view" : "notice") : "loading");
  useEffect(() => {
    if (stage !== "loading") headingRef.current?.focus();
  }, [stage]);

  return (
    <>
      <title>{pageTitle("Su espacio del caso")}</title>
      <meta name="robots" content="noindex" />

      <div className={`${styles.screen} ${portal.screen}`}>
        {problem?.kind === "gone" && (
          <section className={styles.notice} aria-labelledby={TITLE_ID}>
            <VinculoIcon size={20} aria-hidden="true" />
            <h1
              id={TITLE_ID}
              className={styles.noticeTitle}
              ref={headingRef}
              tabIndex={-1}
            >
              Este enlace ya no sirve
            </h1>
            <p>
              Venció, el despacho lo reemplazó con uno nuevo o le quitó el
              acceso.
            </p>
            {token && (
              <>
                {!renew.isSuccess && (
                  <p>
                    Si el acceso cumple las condiciones, puede pedir un enlace
                    nuevo para el correo con que lo invitaron.
                  </p>
                )}
                <Button
                  type="button"
                  busy={renew.isPending}
                  keepFocusWhileBusy
                  aria-disabled={renew.isSuccess || undefined}
                  onClick={() => {
                    if (!renew.isPending && !renew.isSuccess)
                      renew.mutate({ body: { token } });
                  }}
                >
                  {renew.isSuccess
                    ? "Solicitud enviada"
                    : renew.isPending
                      ? "Enviando"
                      : "Pedir un enlace nuevo"}
                </Button>
                {renew.isError && (
                  <Notice tone="error">
                    <p>
                      {apiProblem(renew.error).status === 429
                        ? MESSAGES.tooManyAttempts
                        : "No pudimos pedir un enlace nuevo. Inténtelo de nuevo."}
                    </p>
                  </Notice>
                )}
              </>
            )}
            {renew.isSuccess && (
              <p role="status">
                Si el acceso cumple las condiciones, solicitamos el envío de un
                enlace nuevo al correo con que lo invitaron. Puede tardar unos
                minutos. Si no llega, revise la carpeta de spam o contacte al
                despacho.
              </p>
            )}
            {!token && (
              <p>Pídale al despacho que le envíe el enlace otra vez.</p>
            )}
          </section>
        )}

        {problem?.kind === "tooManyAttempts" && (
          <section className={styles.alert}>
            <h1 ref={headingRef} tabIndex={-1}>
              Espere antes de volver a entrar
            </h1>
            <p>{MESSAGES.tooManyAttempts}</p>
          </section>
        )}
        {problem?.kind === "system" && (
          <section className={styles.alert}>
            <h1 ref={headingRef} tabIndex={-1}>
              No pudimos abrir su espacio
            </h1>
            <SystemError requestId={problem.requestId} />
            {token && (
              <Button
                variant="secondary"
                size="sm"
                busy={view.isPending}
                keepFocusWhileBusy
                onClick={() => view.mutate({ body: { token } })}
              >
                Intentar de nuevo
              </Button>
            )}
          </section>
        )}

        {!problem && !data && <p role="status">Abriendo su espacio</p>}

        {!problem && data && !data.notice_accepted && (
          <>
            <header className={styles.intro}>
              <h1
                id={TITLE_ID}
                className={styles.title}
                ref={headingRef}
                tabIndex={-1}
              >
                Hola, {data.client_name}
              </h1>
              <p className={styles.lead}>
                {data.organization_name} le abrió este espacio para que siga su
                caso. Antes de entrar, lea cómo cuidamos sus datos.
              </p>
            </header>
            <div className={portal.notice}>
              <h2>Aviso sobre sus datos personales</h2>
              {/* Texto de la versión PORTAL_NOTICE_VERSION (config/legal.ts). Si cambia, cambia
                  también esa fecha. */}
              <p>
                {data.organization_name} es el responsable del tratamiento de
                sus datos en este espacio. ALETHEIA, como encargada, los guarda
                y los procesa por cuenta del despacho, conforme a la Ley 1581 de
                2012.
              </p>
              <p>
                Usamos su nombre, su correo y la información de su caso que el
                despacho decida compartirle, solo para que usted pueda seguirlo.
                No la usamos para publicidad ni la entregamos a terceros ajenos
                al servicio.
              </p>
              <p>
                Usted puede conocer, actualizar o corregir sus datos y pedir que
                se supriman escribiendo al despacho. Si nos escribe a{" "}
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>, le
                llevamos su solicitud al despacho. Más detalles en la{" "}
                <Link to={legalRoute("privacidad")}>
                  política de tratamiento de datos
                </Link>
                .
              </p>
            </div>
            <div className={styles.submit}>
              <Button
                type="button"
                block
                busy={accept.isPending}
                keepFocusWhileBusy
                onClick={() => {
                  if (token && !accept.isPending)
                    accept.mutate({ body: { token } });
                }}
              >
                {accept.isPending
                  ? "Abriendo su espacio"
                  : "Entiendo y quiero entrar"}
              </Button>
            </div>
            {accept.isError && (
              <Notice tone="error">
                <p>
                  {apiProblem(accept.error).status === 429
                    ? MESSAGES.tooManyAttempts
                    : "No pudimos guardar su aceptación. Inténtelo de nuevo."}
                </p>
              </Notice>
            )}
          </>
        )}

        {!problem && data?.notice_accepted && (
          <>
            <header className={styles.intro}>
              <h1
                id={TITLE_ID}
                className={styles.title}
                ref={headingRef}
                tabIndex={-1}
              >
                {data.case_title}
              </h1>
              <p className={styles.lead}>
                <CirculoVistoIcon size={16} aria-hidden="true" /> Caso{" "}
                {data.case_status === "open" ? "abierto" : "archivado"} en{" "}
                {data.organization_name}.
              </p>
            </header>
            {data.updates.length === 0 ? (
              <p className={portal.empty}>
                El despacho todavía no le ha publicado avisos. Cuando lo haga,
                los verá aquí.
              </p>
            ) : (
              <ol className={portal.updates} aria-label="Avisos del despacho">
                {data.updates.map((item) => (
                  <li key={item.id} className={portal.update}>
                    <header>
                      <strong>{item.author_name}</strong>
                      <time dateTime={item.created_at}>
                        {colombianDate(item.created_at)}
                      </time>
                    </header>
                    <p>{item.body}</p>
                  </li>
                ))}
              </ol>
            )}
            {data.documents.length > 0 && (
              <section
                className={portal.messages}
                aria-labelledby="documentos-del-cliente"
              >
                <h2 id="documentos-del-cliente">Documentos</h2>
                <p className={portal.empty}>
                  Copias que el despacho dejó para usted. Antes de entregarle
                  cada archivo, ALETHEIA comprueba que no se haya alterado.
                </p>
                <ul className={portal.documents} aria-label="Documentos">
                  {data.documents.map((item) => (
                    <li key={item.id} className={portal.document}>
                      <div>
                        <strong>{item.filename}</strong>
                        <span>
                          {formatBytes(item.size_bytes)}, publicado el{" "}
                          {colombianDate(item.created_at)}
                        </span>
                      </div>
                      <form
                        action="/api/v1/client-portal/documents/download"
                        method="post"
                      >
                        <input type="hidden" name="token" value={token ?? ""} />
                        <input
                          type="hidden"
                          name="document_id"
                          value={item.id}
                        />
                        <Button
                          type="submit"
                          variant="secondary"
                          size="sm"
                          aria-label={`Descargar ${item.filename}`}
                        >
                          Descargar
                        </Button>
                      </form>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section
              className={portal.messages}
              aria-labelledby="mensajes-del-cliente"
            >
              <h2 id="mensajes-del-cliente">Escribirle al despacho</h2>
              {data.case_status === "open" ? (
                <form
                  className={portal.messageForm}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const body = text.trim();
                    if (
                      !token ||
                      !body ||
                      send.isPending ||
                      sendUnconfirmed ||
                      checkMessages.isPending ||
                      sending.current
                    )
                      return;
                    sending.current = true;
                    setSendStatus("");
                    setSendError("");
                    setSendUnconfirmed(false);
                    submitRef.current?.focus();
                    send.mutate({ body: { token, body } });
                  }}
                >
                  <Field
                    label="Su mensaje"
                    multiline
                    rows={4}
                    maxLength={2000}
                    value={text}
                    help="El despacho lo lee en el caso. No es una consulta urgente: para eso llame."
                    disabled={send.isPending}
                    onChange={(event) => setText(event.target.value)}
                  />
                  <Button
                    ref={submitRef}
                    type="submit"
                    busy={send.isPending}
                    keepFocusWhileBusy
                    aria-disabled={
                      text.trim() === "" ||
                      sendUnconfirmed ||
                      checkMessages.isPending ||
                      undefined
                    }
                  >
                    {send.isPending ? "Enviando mensaje" : "Enviar mensaje"}
                  </Button>
                  <p
                    role="status"
                    className={sendStatus ? portal.feedback : "visually-hidden"}
                  >
                    {sendStatus}
                  </p>
                  {sendError && (
                    <Notice tone="error">
                      <p>{sendError}</p>
                    </Notice>
                  )}
                  {sendUnconfirmed && (
                    <Button
                      variant="secondary"
                      busy={checkMessages.isPending}
                      keepFocusWhileBusy
                      onClick={() => {
                        if (token && !checkMessages.isPending)
                          checkMessages.mutate({ body: { token } });
                      }}
                    >
                      {checkMessages.isPending
                        ? "Consultando mensajes"
                        : "Comprobar mensajes"}
                    </Button>
                  )}
                </form>
              ) : (
                <p className={portal.empty}>
                  El caso está archivado y ya no recibe mensajes.
                </p>
              )}
              {data.messages.length > 0 && (
                <ol className={portal.updates} aria-label="Sus mensajes">
                  {data.messages.map((item) => (
                    <li key={item.id} className={portal.update}>
                      <header>
                        <strong>Usted</strong>
                        <time dateTime={item.created_at}>
                          {colombianDate(item.created_at)}
                        </time>
                      </header>
                      <p>{item.body}</p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <p className={portal.foot}>
              Este enlace es personal y vale hasta el{" "}
              {colombianDate(data.expires_at)} (hora de Colombia). No lo
              reenvíe.
            </p>
          </>
        )}
      </div>
    </>
  );
}
