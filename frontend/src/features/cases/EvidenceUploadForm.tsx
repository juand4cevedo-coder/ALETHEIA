import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import {
  listCasesQueryKey,
  listEvidencesInfiniteQueryKey,
  readCaseQueryKey,
} from "../../api/generated/@tanstack/react-query.gen.ts";
import { sessionUpload } from "../../api/sessionFetch.ts";
import { Button } from "../../components/ui/Button.tsx";
import { ButtonLink } from "../../components/ui/ButtonLink.tsx";
import { Field } from "../../components/ui/Field.tsx";
import { FileDropzone } from "../../components/ui/FileDropzone.tsx";
import fieldStyles from "../../components/ui/Field.module.css";
import { Notice } from "../../components/ui/Notice.tsx";
import { Select } from "../../components/ui/Select.tsx";
import { ROUTES } from "../../config/routes.ts";
import {
  clearEvidenceDraft,
  EVIDENCE_UPLOAD_UNCONFIRMED,
  markEvidenceUploadUnconfirmed,
  readEvidenceDraft,
  saveEvidenceDraft,
} from "./evidenceDraft.ts";
import styles from "./EvidenceUploadForm.module.css";

type Result = {
  id: string;
  sha256: string;
  size_bytes: number;
  tsa_status: string;
};

const TYPES = [
  ["document", "Documento"],
  ["chat", "Conversación"],
  ["email", "Correo"],
  ["audio", "Audio"],
  ["image", "Imagen"],
  ["other", "Otro"],
] as const;

const TYPE_OPTIONS = TYPES.map(([value, label]) => ({ value, label }));

export function EvidenceUploadForm({
  caseId,
  owner,
}: {
  caseId: string;
  owner: string;
}) {
  const queryClient = useQueryClient();
  const [type, setType] = useState(
    () => readEvidenceDraft(owner, caseId)?.type ?? "document",
  );
  const [origin, setOrigin] = useState(
    () => readEvidenceDraft(owner, caseId)?.origin ?? "",
  );
  const [file, setFile] = useState<File | null>(
    () => readEvidenceDraft(owner, caseId)?.file ?? null,
  );
  const [unconfirmed, setUnconfirmed] = useState(
    () => readEvidenceDraft(owner, caseId)?.unconfirmed ?? false,
  );
  const [request, setRequest] = useState(
    () => readEvidenceDraft(owner, caseId)?.request ?? null,
  );
  useEffect(() => {
    saveEvidenceDraft(owner, caseId, {
      type,
      origin,
      file,
      unconfirmed,
      request,
    });
  }, [owner, caseId, type, origin, file, unconfirmed, request]);
  const form = useRef<HTMLFormElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() =>
    unconfirmed
      ? "No recibimos la confirmación. Revise la lista de evidencias antes de volver a intentarlo."
      : "",
  );
  useEffect(() => {
    function showUnconfirmed() {
      if (readEvidenceDraft(owner, caseId)?.unconfirmed) {
        setUnconfirmed(true);
        setError(
          "No recibimos la confirmación. Revise la lista de evidencias antes de volver a intentarlo.",
        );
      }
    }
    window.addEventListener(EVIDENCE_UPLOAD_UNCONFIRMED, showUnconfirmed);
    return () =>
      window.removeEventListener(EVIDENCE_UPLOAD_UNCONFIRMED, showUnconfirmed);
  }, [owner, caseId]);
  const [refreshWarning, setRefreshWarning] = useState(false);
  const [fileError, setFileError] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [progress, setProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);
  const fileId = useId();
  const fileLabelId = useId();
  const fileHelpId = useId();
  const fileErrorId = useId();

  useEffect(() => {
    if (!fileError) return;
    form.current
      ?.querySelector<HTMLInputElement>('input[type="file"]')
      ?.focus();
  }, [fileError]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setError("");
    setRefreshWarning(false);
    setResult(null);
    const fields = event.currentTarget.elements;
    const type = fields.namedItem("tipo") as HTMLSelectElement | null;
    const origin = fields.namedItem("origen") as HTMLInputElement | null;
    const fileInput = fields.namedItem("archivo") as HTMLInputElement | null;
    const file = fileInput?.files?.[0];
    if (!type || !origin || !file || file.size === 0) {
      if (fileError) fileInput?.focus();
      setFileError(true);
      return;
    }
    setFileError(false);
    submitting.current = true;
    const currentFile = readEvidenceDraft(owner, caseId)?.file ?? file;
    const previous = readEvidenceDraft(owner, caseId)?.request;
    const pending =
      previous &&
      previous.file === currentFile &&
      previous.type === type.value &&
      previous.origin === origin.value
        ? previous
        : {
            key: crypto.randomUUID(),
            type: type.value,
            origin: origin.value,
            file: currentFile,
          };
    saveEvidenceDraft(owner, caseId, {
      type: type.value,
      origin: origin.value,
      file: currentFile,
      unconfirmed,
      request: pending,
    });
    setRequest(pending);
    const submittedDraft = readEvidenceDraft(owner, caseId);
    submitButton.current?.focus();
    setBusy(true);
    setProgress(null);
    try {
      const body = new FormData();
      body.append("tipo", type.value);
      body.append("origen", origin.value);
      body.append("archivo", file, file.name);
      const response = await sessionUpload(
        new URL(`/api/v1/cases/${caseId}/evidences`, window.location.origin),
        body,
        {
          headers: {
            "X-Aletheia-Request": "1",
            "Idempotency-Key": pending.key,
          },
          onProgress: (next) => setProgress(next),
        },
      );
      if (!response.ok) {
        if (response.status >= 500) {
          if (submittedDraft)
            markEvidenceUploadUnconfirmed(owner, caseId, submittedDraft);
          setUnconfirmed(true);
          setError(
            "No recibimos la confirmación. Revise la lista de evidencias antes de volver a intentarlo.",
          );
        } else if (response.status === 413) {
          setError(
            "El archivo supera el límite de tamaño o el espacio disponible del plan.",
          );
        } else if (response.status === 403) {
          setError("Ya no tiene permiso para subir evidencia a este caso.");
        } else if (response.status === 409) {
          setError("Este caso o despacho no admite nuevas evidencias.");
        } else if (response.status === 422) {
          setError("Revise el tipo, el origen y el archivo seleccionado.");
        } else {
          setError("No pudimos conservar el archivo. Inténtelo de nuevo.");
        }
        return;
      }
      const saved = (await response.json()) as Result;
      if (submittedDraft) clearEvidenceDraft(owner, caseId, submittedDraft);
      setResult(saved);
      form.current?.reset();
      setType("document");
      setOrigin("");
      setFile(null);
      setUnconfirmed(false);
      setRequest(null);
      const refreshes = await Promise.allSettled([
        queryClient.invalidateQueries(
          { queryKey: readCaseQueryKey({ path: { case_id: caseId } }) },
          { throwOnError: true },
        ),
        queryClient.invalidateQueries(
          { queryKey: listCasesQueryKey() },
          { throwOnError: true },
        ),
        queryClient.invalidateQueries(
          {
            queryKey: listEvidencesInfiniteQueryKey({
              path: { case_id: caseId },
            }),
          },
          { throwOnError: true },
        ),
      ]);
      setRefreshWarning(
        refreshes.some((refresh) => refresh.status === "rejected"),
      );
    } catch {
      if (submittedDraft)
        markEvidenceUploadUnconfirmed(owner, caseId, submittedDraft);
      setUnconfirmed(true);
      setError(
        "No recibimos la confirmación. Revise la lista de evidencias antes de volver a intentarlo.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
      setProgress(null);
    }
  }

  const percent =
    progress && progress.total > 0
      ? Math.min(100, Math.floor((progress.loaded / progress.total) * 100))
      : null;
  const announcement = result
    ? "Archivo conservado. La huella SHA-256 está disponible debajo del formulario."
    : busy
      ? percent === 100
        ? "Archivo enviado. Esperando confirmación."
        : "Subiendo el archivo."
      : "";

  return (
    <section className={styles.box} aria-labelledby="evidence-upload-title">
      <h2 id="evidence-upload-title">Agregar evidencia</h2>
      <p>
        Indique qué recibe y de dónde proviene. El origen queda registrado como
        su declaración.
      </p>
      <p className="visually-hidden" role="status">
        {announcement}
      </p>
      <form
        ref={form}
        onSubmit={(event) => void submit(event)}
        className={styles.form}
      >
        <Select
          label="Tipo de archivo"
          name="tipo"
          required
          disabled={busy}
          value={type}
          onChange={(event) => setType(event.target.value)}
          options={TYPE_OPTIONS}
        />
        <Field
          label="Origen declarado"
          name="origen"
          required
          maxLength={500}
          value={origin}
          onChange={(event) => setOrigin(event.target.value)}
          disabled={busy}
          help="Por ejemplo: entregado por el cliente."
        />
        <div className={fieldStyles.field}>
          <label
            htmlFor={fileId}
            id={fileLabelId}
            className={fieldStyles.label}
          >
            Archivo
          </label>
          <FileDropzone
            id={fileId}
            name="archivo"
            labelledBy={fileLabelId}
            required
            disabled={busy}
            describedBy={
              fileError ? `${fileHelpId} ${fileErrorId}` : fileHelpId
            }
            invalid={fileError}
            initialFile={file}
            onFileChange={(selected) => {
              setFile(selected);
              setRequest(null);
              setFileError(false);
            }}
            progress={percent}
          />
          <p id={fileHelpId} className={fieldStyles.help}>
            Cualquier tipo de archivo, hasta el límite de su plan.
          </p>
          {fileError && (
            <p id={fileErrorId} className={fieldStyles.error}>
              Seleccione un archivo con contenido.
            </p>
          )}
        </div>
        <Button ref={submitButton} type="submit" busy={busy} keepFocusWhileBusy>
          {busy ? "Conservando archivo" : "Conservar evidencia"}
        </Button>
        {percent !== null && (
          <p aria-hidden="true">
            {percent === 100
              ? "Esperando confirmación"
              : `Subiendo el archivo: ${percent} %`}
          </p>
        )}
      </form>
      {error && (
        <Notice tone="error">
          <p>{error}</p>
        </Notice>
      )}
      {result && (
        <Notice tone="success" announce={false}>
          <p>Archivo conservado. La huella SHA-256 es:</p>
          <code className={styles.hash} translate="no">
            {result.sha256}
          </code>
          <p>
            Puede comparar la huella calculada del archivo con esta para
            comprobar si coinciden. Consulte el estado del sello de tiempo en el
            detalle.
          </p>
          <ButtonLink
            to={ROUTES.evidenceDetail(caseId, result.id)}
            variant="secondary"
            size="sm"
          >
            Ver evidencia conservada
          </ButtonLink>
        </Notice>
      )}
      {refreshWarning && (
        <Notice tone="warning">
          El archivo se conservó, pero algunos datos de la página no se
          actualizaron. Actualice la página para volver a consultarlos.
        </Notice>
      )}
    </section>
  );
}
