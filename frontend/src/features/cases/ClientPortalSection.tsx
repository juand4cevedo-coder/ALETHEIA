import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import {
  inviteClientMutation,
  listPortalAccessesOptions,
  listPortalAccessesQueryKey,
  listPortalDocumentsOptions,
  listPortalDocumentsQueryKey,
  removePortalDocumentMutation,
  listPortalMessagesOptions,
  listPortalMessagesQueryKey,
  markPortalMessagesReadMutation,
  listPortalUpdatesOptions,
  listPortalUpdatesQueryKey,
  publishPortalUpdateMutation,
  revokeClientAccessMutation,
} from "../../api/generated/@tanstack/react-query.gen.ts";
import type { PortalAccessOut } from "../../api/generated/index.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Checkbox } from "../../components/ui/Checkbox.tsx";
import { Field } from "../../components/ui/Field.tsx";
import { FileDropzone } from "../../components/ui/FileDropzone.tsx";
import fieldStyles from "../../components/ui/Field.module.css";
import { Notice } from "../../components/ui/Notice.tsx";
import { sessionUpload } from "../../api/sessionFetch.ts";
import { apiProblem } from "../auth/apiProblem.ts";
import { formatBytes } from "../billing/format.ts";
import { EMAIL_MAX_LENGTH, EMAIL_PATTERN } from "../auth/signUp.ts";
import { formatColombiaTime } from "./dates.ts";
import {
  clearPortalFileDraft,
  markPortalUploadUnconfirmed,
  PORTAL_UPLOAD_UNCONFIRMED,
  portalFileRequestKey,
  portalUploadUnconfirmed,
  readPortalFileDraft,
  savePortalFileDraft,
} from "./portalFileDraft.ts";
import {
  clearPortalInvitation,
  clearPortalUpdate,
  readPortalDraft,
  savePortalDraft,
} from "./portalDraft.ts";
import styles from "./ClientPortalSection.module.css";

const MAX_UPDATE = 2000;

const STATUS_LABEL: Record<PortalAccessOut["status"], string> = {
  active: "Con acceso",
  expired: "Enlace vencido",
  revoked: "Sin acceso",
};

// El portal muestra al cliente el estado del caso y lo que el despacho comparte con él.
// Las notas, tareas y evidencias del caso no se comparten automáticamente.
export function ClientPortalSection({
  caseId,
  caseOpen,
  owner,
}: {
  caseId: string;
  caseOpen: boolean;
  owner: string;
}) {
  const queryClient = useQueryClient();
  const path = { case_id: caseId };
  const accesses = useQuery(listPortalAccessesOptions({ path }));
  const updates = useQuery(listPortalUpdatesOptions({ path }));
  const messages = useQuery(listPortalMessagesOptions({ path }));
  const markRead = useMutation({
    ...markPortalMessagesReadMutation(),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: listPortalMessagesQueryKey({ path }),
      }),
  });
  const unread = messages.data?.unread_count ?? 0;
  const {
    mutate: markAsRead,
    isPending: marking,
    isError: markFailed,
  } = markRead;
  // Abrir la pestaña es leer: lo nuevo se marca una vez que la lista llegó.
  useEffect(() => {
    if (unread > 0 && !marking && !markFailed)
      markAsRead({ path: { case_id: caseId } });
  }, [unread, marking, markFailed, markAsRead, caseId]);
  const countId = useId();
  const documents = useQuery(listPortalDocumentsOptions({ path }));
  const fileForm = useRef<HTMLFormElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const uploadInFlight = useRef(false);
  const documentsTitle = useRef<HTMLHeadingElement>(null);
  const removeDocumentButton = useRef<HTMLButtonElement>(null);
  const accessesTitle = useRef<HTMLHeadingElement>(null);
  const revokeButton = useRef<HTMLButtonElement>(null);
  const messagesTitle = useRef<HTMLHeadingElement>(null);
  const updatesTitle = useRef<HTMLHeadingElement>(null);
  const documentFileId = useId();
  const documentErrorId = useId();
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState(() =>
    readPortalFileDraft(owner, caseId),
  );
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadFailure, setUploadFailure] = useState(() =>
    portalUploadUnconfirmed(owner, caseId)
      ? "No recibimos la confirmación. Revise la lista de documentos antes de volver a intentarlo."
      : "",
  );
  useEffect(() => {
    function showUnconfirmed() {
      if (portalUploadUnconfirmed(owner, caseId))
        setUploadFailure(
          "No recibimos la confirmación. Revise la lista de documentos antes de volver a intentarlo.",
        );
    }
    window.addEventListener(PORTAL_UPLOAD_UNCONFIRMED, showUnconfirmed);
    return () =>
      window.removeEventListener(PORTAL_UPLOAD_UNCONFIRMED, showUnconfirmed);
  }, [owner, caseId]);
  const [fileInvalid, setFileInvalid] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [refreshWarning, setRefreshWarning] = useState(false);
  const removeDocument = useMutation({
    ...removePortalDocumentMutation(),
    onSettled: async () => {
      if (document.activeElement === removeDocumentButton.current)
        documentsTitle.current?.focus();
      await queryClient.invalidateQueries({
        queryKey: listPortalDocumentsQueryKey({ path }),
      });
    },
  });

  useEffect(() => {
    if (fileInvalid)
      fileForm.current
        ?.querySelector<HTMLInputElement>('input[type="file"]')
        ?.focus();
  }, [fileInvalid]);

  async function submitDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploadInFlight.current) return;
    const fileInput = event.currentTarget.elements.namedItem(
      "archivo",
    ) as HTMLInputElement;
    const file = fileInput.files?.[0];
    if (!file || file.size === 0) {
      if (fileInvalid) fileInput.focus();
      setFileInvalid(true);
      return;
    }
    setFileInvalid(false);
    uploadInFlight.current = true;
    uploadButton.current?.focus();
    setUploading(true);
    setUploadFailure("");
    setUploadSuccess(false);
    setRefreshWarning(false);
    const submittedFile = readPortalFileDraft(owner, caseId);
    const requestKey = portalFileRequestKey(
      owner,
      caseId,
      submittedFile ?? file,
    );
    try {
      // El cuerpo tiene la misma forma que el de la evidencia; aquí tipo y origen son fijos.
      const body = new FormData();
      body.append("tipo", "document");
      body.append("origen", "Copia para el cliente");
      body.append("archivo", file, file.name);
      const response = await sessionUpload(
        new URL(
          `/api/v1/cases/${caseId}/portal/documents`,
          window.location.origin,
        ),
        body,
        {
          headers: { "X-Aletheia-Request": "1", "Idempotency-Key": requestKey },
          onProgress: (next) =>
            setProgress(
              next.total > 0
                ? Math.min(100, Math.floor((next.loaded / next.total) * 100))
                : null,
            ),
        },
      );
      if (!response.ok) {
        if (response.status >= 500 && submittedFile) {
          markPortalUploadUnconfirmed(owner, caseId);
        }
        setUploadFailure(
          response.status >= 500
            ? "No recibimos la confirmación. Revise la lista de documentos antes de volver a intentarlo."
            : response.status === 413
              ? "El archivo pesa más de 25 MB o supera el espacio disponible del plan."
              : response.status === 409
                ? "Un caso archivado no admite documentos nuevos."
                : response.status === 403
                  ? "Ya no tiene permiso para subir documentos a este caso."
                  : "No pudimos conservar el archivo. Inténtelo de nuevo.",
        );
        return;
      }
      if (submittedFile) clearPortalFileDraft(owner, caseId, submittedFile);
      fileForm.current?.reset();
      setSelectedFile(null);
      setUploadSuccess(true);
      try {
        await queryClient.invalidateQueries(
          { queryKey: listPortalDocumentsQueryKey({ path }) },
          { throwOnError: true },
        );
      } catch {
        setRefreshWarning(true);
      }
    } catch {
      if (submittedFile) markPortalUploadUnconfirmed(owner, caseId);
      setUploadFailure(
        "No recibimos la confirmación. Revise la lista de documentos antes de volver a intentarlo.",
      );
    } finally {
      uploadInFlight.current = false;
      setUploading(false);
      setProgress(null);
    }
  }

  const [initial] = useState(() => readPortalDraft(owner, caseId));
  const [name, setName] = useState(initial?.name ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  // El despacho es el responsable de los datos de su cliente (ADR-065): confirma que tiene su
  // autorización antes de invitarlo, y la API lo deja en la auditoría.
  const [authorized, setAuthorized] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const [inviteFailure, setInviteFailure] = useState("");
  const [body, setBody] = useState(initial?.body ?? "");
  useEffect(() => {
    savePortalDraft(owner, caseId, { name, email, body });
  }, [owner, caseId, name, email, body]);
  const [publishMessage, setPublishMessage] = useState("");
  const [publishFailure, setPublishFailure] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);

  async function refreshAccesses() {
    await queryClient.invalidateQueries({
      queryKey: listPortalAccessesQueryKey({ path }),
    });
  }

  const invite = useMutation({
    ...inviteClientMutation(),
    onSuccess: async (_, variables) => {
      if (variables.body)
        clearPortalInvitation(
          owner,
          caseId,
          variables.body.client_name,
          variables.body.client_email,
        );
      setInviteMessage(
        `Registramos la invitación para ${variables.body?.client_email}. El correo puede tardar unos minutos. Si ya tenía acceso, el enlace anterior dejó de servir.`,
      );
      setInviteFailure("");
      setName("");
      setEmail("");
      setAuthorized(false);
      await refreshAccesses();
    },
    onError: (failure) => {
      setInviteMessage("");
      const { status } = apiProblem(failure);
      setInviteFailure(
        status === 409
          ? "Un caso archivado conserva lo compartido, pero no admite invitaciones nuevas."
          : status === 429
            ? "Envió muchas invitaciones seguidas. Espere unos minutos."
            : "No pudimos enviar la invitación. Inténtelo de nuevo.",
      );
    },
  });

  const revoke = useMutation({
    ...revokeClientAccessMutation(),
    onSuccess: async () => {
      if (document.activeElement === revokeButton.current)
        accessesTitle.current?.focus();
      await refreshAccesses();
    },
  });

  const publish = useMutation({
    ...publishPortalUpdateMutation(),
    onSuccess: async (_, variables) => {
      if (variables.body) clearPortalUpdate(owner, caseId, variables.body.body);
      setBody("");
      setPublishMessage(
        "El aviso ya está disponible en el portal del cliente.",
      );
      setPublishFailure("");
      await queryClient.invalidateQueries({
        queryKey: listPortalUpdatesQueryKey({ path }),
      });
    },
    onError: (failure) => {
      setPublishFailure(
        apiProblem(failure).status === 409
          ? "Un caso archivado conserva lo compartido, pero no admite avisos nuevos."
          : "No pudimos publicar el aviso. Inténtelo de nuevo.",
      );
    },
  });

  const cannotInvite =
    invite.isPending ||
    name.trim() === "" ||
    email.trim() === "" ||
    !authorized;
  const cannotPublish = publish.isPending || body.trim() === "";
  const inviteStatus =
    inviteMessage ||
    (invite.isPending && !inviteFailure ? "Enviando la invitación" : "");
  const publishStatus =
    publishMessage ||
    (publish.isPending && !publishFailure ? "Publicando el aviso" : "");

  function submitInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cannotInvite) return;
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address) || address.length > EMAIL_MAX_LENGTH) {
      setEmailError(
        "Escriba un correo válido, por ejemplo nombre@dominio.com.",
      );
      return;
    }
    setEmailError("");
    setInviteMessage("");
    setInviteFailure("");
    invite.mutate({
      path,
      body: {
        client_name: name.trim(),
        client_email: address,
        client_authorized: authorized,
      },
    });
  }

  function submitUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cannotPublish) return;
    setPublishMessage("");
    setPublishFailure("");
    publish.mutate({ path, body: { body: body.trim() } });
  }

  const list = accesses.data?.items ?? [];

  return (
    <section aria-labelledby="client-portal-title" className={styles.section}>
      <div className={styles.heading}>
        <h2
          id="client-portal-title"
          ref={titleRef}
          tabIndex={caseOpen ? undefined : -1}
        >
          Portal del cliente
        </h2>
        <p>
          Su cliente entra con un enlace que le llega al correo, sin crear
          cuenta. Allí ve el título y el estado del caso, los avisos y los
          documentos que comparta aquí. También puede escribirle al despacho.
          Antes de ver el caso, acepta un aviso sobre el tratamiento de sus
          datos.
        </p>
      </div>

      {caseOpen ? (
        <form className={styles.form} onSubmit={submitInvite} noValidate>
          <h3>Invitar a un cliente</h3>
          <Field
            label="Nombre del cliente"
            autoComplete="off"
            maxLength={120}
            value={name}
            disabled={invite.isPending}
            onChange={(event) => setName(event.target.value)}
          />
          <Field
            label="Correo del cliente"
            type="email"
            autoComplete="off"
            maxLength={EMAIL_MAX_LENGTH}
            value={email}
            error={emailError}
            help="Si ya tiene acceso, invitarlo otra vez le reenvía el enlace y el anterior deja de servir."
            disabled={invite.isPending}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Checkbox
            checked={authorized}
            disabled={invite.isPending}
            onChange={(event) => setAuthorized(event.target.checked)}
          >
            Mi cliente me autorizó a tratar sus datos y a compartirlos con él
            por este portal.
          </Checkbox>
          <Button type="submit" aria-disabled={cannotInvite}>
            Enviar invitación
          </Button>
          <div
            role="status"
            className={inviteStatus ? undefined : "visually-hidden"}
          >
            {inviteStatus && (
              <Notice
                tone={inviteMessage ? "success" : "info"}
                announce={false}
              >
                <p>{inviteStatus}</p>
              </Notice>
            )}
          </div>
          <div
            role="alert"
            className={inviteFailure ? undefined : "visually-hidden"}
          >
            {inviteFailure && (
              <Notice tone="error" announce={false}>
                <p>{inviteFailure}</p>
              </Notice>
            )}
          </div>
        </form>
      ) : (
        <Notice
          tone="info"
          dismissId="caso-archivado-portal"
          dismissFocusRef={titleRef}
        >
          <p>
            El caso está archivado: lo ya compartido se conserva, pero no admite
            invitaciones ni avisos nuevos.
          </p>
        </Notice>
      )}

      <div className={styles.block}>
        <h3 ref={accessesTitle} tabIndex={-1}>
          Clientes con acceso
        </h3>
        {accesses.isPending && <p role="status">Cargando accesos</p>}
        {accesses.isError && (
          <>
            <Notice tone="error">
              No pudimos consultar los accesos de este caso.
            </Notice>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                accessesTitle.current?.focus();
                void accesses.refetch();
              }}
            >
              Reintentar accesos
            </Button>
          </>
        )}
        {accesses.isSuccess && list.length === 0 && (
          <p className={styles.muted}>Todavía no invitó a ningún cliente.</p>
        )}
        {list.length > 0 && (
          <ul className={styles.list} aria-label="Clientes con acceso">
            {list.map((access) => (
              <li key={access.id} className={styles.row}>
                <div>
                  <strong>{access.client_name}</strong>
                  <span>{access.client_email}</span>
                  <span className={styles.muted}>
                    {STATUS_LABEL[access.status]}
                  </span>
                  {access.notice_accepted_at ? (
                    <span className={styles.muted}>
                      Aceptó el aviso de datos el{" "}
                      {formatColombiaTime(access.notice_accepted_at)}
                    </span>
                  ) : (
                    access.status === "active" && (
                      <span className={styles.muted}>
                        Aún no acepta el aviso de datos
                      </span>
                    )
                  )}
                  {access.last_visit_at && (
                    <span className={styles.muted}>
                      Última visita {formatColombiaTime(access.last_visit_at)}
                    </span>
                  )}
                </div>
                {access.status !== "revoked" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Quitar acceso a ${access.client_name} (${access.client_email})`}
                    busy={
                      revoke.isPending &&
                      revoke.variables?.path.access_id === access.id
                    }
                    keepFocusWhileBusy
                    onClick={(event) => {
                      revokeButton.current = event.currentTarget;
                      revoke.mutate({
                        path: { case_id: caseId, access_id: access.id },
                      });
                    }}
                  >
                    Quitar acceso
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {revoke.isError && (
          <Notice tone="error">
            <p>No pudimos quitar el acceso. Inténtelo de nuevo.</p>
          </Notice>
        )}
      </div>

      <div className={styles.block}>
        <h3 ref={documentsTitle} tabIndex={-1}>
          Documentos para el cliente
        </h3>
        <p className={styles.muted}>
          Suba una copia pensada para el cliente, de hasta 25 MB. No es
          evidencia: no entra a la cadena de custodia ni reemplaza el original.
          Va cifrada, y cada descarga queda en la auditoría. Al subirla, el
          cliente recibe un correo que avisa de novedades, sin el nombre del
          archivo.
        </p>
        {caseOpen && (
          <form
            ref={fileForm}
            className={styles.form}
            onSubmit={(event) => void submitDocument(event)}
          >
            <div className={fieldStyles.field}>
              <label
                htmlFor={documentFileId}
                id={`${documentFileId}-label`}
                className={fieldStyles.label}
              >
                Archivo para el cliente
              </label>
              <FileDropzone
                id={documentFileId}
                name="archivo"
                labelledBy={`${documentFileId}-label`}
                required
                disabled={uploading}
                initialFile={selectedFile}
                invalid={fileInvalid}
                describedBy={fileInvalid ? documentErrorId : undefined}
                onFileChange={(file) => {
                  setSelectedFile(file);
                  savePortalFileDraft(owner, caseId, file);
                  setFileInvalid(false);
                }}
                progress={uploading ? progress : null}
              />
              {fileInvalid && (
                <p id={documentErrorId} className={fieldStyles.error}>
                  Seleccione un archivo con contenido.
                </p>
              )}
            </div>
            <p className="visually-hidden" role="status">
              {uploading
                ? progress === 100
                  ? "Archivo enviado. Esperando confirmación."
                  : "Subiendo el documento."
                : uploadSuccess
                  ? "Documento subido."
                  : ""}
            </p>
            <Button
              ref={uploadButton}
              type="submit"
              busy={uploading}
              keepFocusWhileBusy
            >
              {uploading
                ? progress === null
                  ? "Subiendo"
                  : progress === 100
                    ? "Esperando confirmación"
                    : `Subiendo ${progress}%`
                : "Subir documento"}
            </Button>
            {uploadFailure && (
              <Notice tone="error">
                <p>{uploadFailure}</p>
              </Notice>
            )}
            {uploadSuccess && (
              <Notice tone="success" announce={false}>
                Documento subido.
              </Notice>
            )}
            {refreshWarning && (
              <Notice tone="warning">
                El documento se subió, pero no pudimos actualizar la lista.
                Reintente la consulta para verla.
              </Notice>
            )}
          </form>
        )}
        {documents.isPending && <p role="status">Cargando documentos</p>}
        {documents.isError && (
          <>
            <Notice tone="error">No pudimos consultar los documentos.</Notice>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                documentsTitle.current?.focus();
                void documents.refetch().then((result) => {
                  if (result.isSuccess) setRefreshWarning(false);
                });
              }}
            >
              Reintentar documentos
            </Button>
          </>
        )}
        {!documents.isError &&
          documents.data &&
          documents.data.items.length === 0 && (
            <p className={styles.muted}>Todavía no subió ningún documento.</p>
          )}
        {!documents.isError &&
          !refreshWarning &&
          documents.data &&
          documents.data.items.length > 0 && (
            <ul className={styles.list} aria-label="Documentos para el cliente">
              {documents.data.items.map((item) => (
                <li key={item.id} className={styles.row}>
                  <div>
                    <strong>{item.filename}</strong>
                    <span className={styles.muted}>
                      {formatBytes(item.size_bytes)}, subido por{" "}
                      {item.uploaded_by_name} el{" "}
                      {formatColombiaTime(item.created_at)}
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Quitar documento ${item.filename}`}
                    busy={
                      removeDocument.isPending &&
                      removeDocument.variables?.path.document_id === item.id
                    }
                    keepFocusWhileBusy
                    onClick={(event) => {
                      removeDocumentButton.current = event.currentTarget;
                      removeDocument.mutate({
                        path: { case_id: caseId, document_id: item.id },
                      });
                    }}
                  >
                    Quitar
                  </Button>
                </li>
              ))}
            </ul>
          )}
        {removeDocument.isError && (
          <Notice tone="error">
            No recibimos confirmación. Actualice la página y revise la lista de
            documentos antes de intentarlo otra vez.
          </Notice>
        )}
      </div>

      <div className={styles.block}>
        <h3 ref={messagesTitle} tabIndex={-1}>
          Mensajes de clientes
        </h3>
        {messages.isPending && <p role="status">Cargando mensajes</p>}
        {messages.isError && (
          <>
            <Notice tone="error">No pudimos consultar los mensajes.</Notice>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                messagesTitle.current?.focus();
                void messages.refetch();
              }}
            >
              Reintentar mensajes
            </Button>
          </>
        )}
        {!messages.isError &&
          messages.data &&
          messages.data.items.length === 0 && (
            <p className={styles.muted}>
              Todavía no le escribió ningún cliente. Para responderle, publique
              un aviso o use sus canales de siempre.
            </p>
          )}
        {messages.data && messages.data.items.length > 0 && (
          <ol className={styles.updates} aria-label="Mensajes de clientes">
            {messages.data.items.map((item) => (
              <li key={item.id} className={styles.update}>
                <header>
                  <strong>
                    {item.client_name}
                    {item.read_at === null && " (nuevo)"}
                  </strong>
                  <time dateTime={item.created_at}>
                    {formatColombiaTime(item.created_at)}
                  </time>
                </header>
                <p>{item.body}</p>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className={styles.block}>
        <h3 ref={updatesTitle} tabIndex={-1}>
          Avisos para el cliente
        </h3>
        {caseOpen && (
          <form className={styles.form} onSubmit={submitUpdate}>
            <Field
              label="Nuevo aviso"
              multiline
              rows={4}
              value={body}
              maxLength={MAX_UPDATE}
              describedBy={countId}
              help="Lo leerá el cliente tal como lo escriba. No copie notas internas ni estrategia. Le llegará un correo que avisa de novedades, sin copiar el aviso."
              disabled={publish.isPending}
              onChange={(event) => setBody(event.target.value)}
            >
              <span id={countId} className={styles.count}>
                {body.length} de {MAX_UPDATE}
              </span>
            </Field>
            <Button type="submit" aria-disabled={cannotPublish}>
              Publicar aviso
            </Button>
            <div
              role="status"
              className={publishStatus ? undefined : "visually-hidden"}
            >
              {publishStatus && (
                <Notice
                  tone={publishMessage ? "success" : "info"}
                  announce={false}
                >
                  <p>{publishStatus}</p>
                </Notice>
              )}
            </div>
            <div
              role="alert"
              className={publishFailure ? undefined : "visually-hidden"}
            >
              {publishFailure && (
                <Notice tone="error" announce={false}>
                  <p>{publishFailure}</p>
                </Notice>
              )}
            </div>
          </form>
        )}
        {updates.isPending && <p role="status">Cargando avisos</p>}
        {updates.isError && (
          <>
            <Notice tone="error">No pudimos consultar los avisos.</Notice>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                updatesTitle.current?.focus();
                void updates.refetch();
              }}
            >
              Reintentar avisos
            </Button>
          </>
        )}
        {!updates.isError &&
          updates.data &&
          updates.data.items.length === 0 && (
            <p className={styles.muted}>Todavía no publicó ningún aviso.</p>
          )}
        {updates.data && updates.data.items.length > 0 && (
          <ol className={styles.updates} aria-label="Avisos publicados">
            {updates.data.items.map((item) => (
              <li key={item.id} className={styles.update}>
                <header>
                  <strong>{item.author_name}</strong>
                  <time dateTime={item.created_at}>
                    {formatColombiaTime(item.created_at)}
                  </time>
                </header>
                <p>{item.body}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
