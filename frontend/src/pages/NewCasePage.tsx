import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type FormEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useNavigate, useOutletContext } from "react-router";

import type { CaseCreate, Me } from "../api/generated";
import {
  createCaseMutation,
  listCasesOptions,
  listCasesQueryKey,
} from "../api/generated/@tanstack/react-query.gen.ts";
import { Button } from "../components/ui/Button.tsx";
import { ButtonLink } from "../components/ui/ButtonLink.tsx";
import { Field } from "../components/ui/Field.tsx";
import { FilingNumber } from "../components/ui/FilingNumber.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { Select } from "../components/ui/Select.tsx";
import { SystemError } from "../components/ui/SystemError.tsx";
import { ROUTES } from "../config/routes.ts";
import { pageTitle } from "../config/site.ts";
import { apiProblem } from "../features/auth/apiProblem.ts";
import {
  CASE_MESSAGES,
  FILING_NUMBER_TAKEN_PROBLEM,
  NOT_ALLOWED,
} from "../features/cases/messages.ts";
import {
  FILING_LENGTH,
  isValidFilingNumber,
  normalizeFilingNumber,
} from "../features/cases/filingNumber.ts";
import { OpeningRecordPreview } from "../features/cases/OpeningRecordPreview.tsx";
import {
  clearNewCaseDraft,
  readNewCaseDraft,
  saveNewCaseDraft,
  type NewCaseDraft,
} from "../features/cases/newCaseDraft.ts";
import {
  PRACTICE_AREA_LABELS,
  type PracticeArea,
} from "../features/cases/practiceAreas.ts";
import { canOpenCases } from "../features/cases/roles.ts";
import { VerifyEmailDialog } from "../features/cases/VerifyEmailDialog.tsx";
import { ROLE_LABELS } from "../features/workspace/roles.ts";
import styles from "./NewCasePage.module.css";
import { CirculoVistoIcon, EscudoAlertaIcon } from "../components/ui/icons.tsx";

// Mismos límites que la API (CaseCreate).
const TITLE_MAX_LENGTH = 160;
const COURT_MAX_LENGTH = 160;
const REFERENCE_MAX_LENGTH = 80;
// Un radicado pegado con separadores ocupa más que sus 23 dígitos.
const FILING_INPUT_MAX_LENGTH = 40;

type FieldKey =
  "title" | "filingNumber" | "practiceArea" | "internalReference" | "court";
type FieldErrors = Partial<Record<FieldKey, string>>;

// Orden de los campos en el formulario: el foco va al primero que tenga un error.
const FIELD_ORDER: readonly FieldKey[] = [
  "title",
  "practiceArea",
  "internalReference",
  "filingNumber",
  "court",
];

// Campo de la API (loc de un 422) y su campo en el formulario, con su mensaje.
const API_FIELDS: Record<string, { field: FieldKey; message: string }> = {
  title: { field: "title", message: CASE_MESSAGES.title },
  filing_number: {
    field: "filingNumber",
    message: CASE_MESSAGES.invalidFilingNumber,
  },
  practice_area: {
    field: "practiceArea",
    message: CASE_MESSAGES.practiceArea,
  },
  internal_reference: {
    field: "internalReference",
    message: CASE_MESSAGES.internalReference,
  },
  court: { field: "court", message: CASE_MESSAGES.court },
};

const PRACTICE_AREA_OPTIONS = [
  { value: "", label: "Sin especificar" },
  ...Object.entries(PRACTICE_AREA_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
];

const NO_PROCESS_YET =
  "Si aún no hay proceso, déjelo vacío y agréguelo cuando lo radique.";

type Failure =
  { kind: "message"; text: string } | { kind: "system"; requestId?: string };

/** Errores de campo de un 422, por su ubicación en el cuerpo (["body", "title"]). */
function fieldErrorsFrom(error: unknown): FieldErrors {
  const entries =
    typeof error === "object" && error !== null && "errors" in error
      ? (error as { errors?: unknown }).errors
      : undefined;
  const errors: FieldErrors = {};
  if (!Array.isArray(entries)) return errors;
  for (const entry of entries) {
    const loc = (entry as { loc?: unknown })?.loc;
    const name = Array.isArray(loc) ? loc[1] : undefined;
    const known = typeof name === "string" ? API_FIELDS[name] : undefined;
    if (known) errors[known.field] = known.message;
  }
  return errors;
}

function filingHelp(digits: string): string {
  if (!digits) return NO_PROCESS_YET;
  if (isValidFilingNumber(digits)) return `23 dígitos. ${NO_PROCESS_YET}`;
  const count = digits.replace(/\D/g, "").length;
  if (count > FILING_LENGTH) {
    return `Tiene ${count} dígitos. Sobran ${count - FILING_LENGTH}.`;
  }
  return `Lleva ${count} de ${FILING_LENGTH} dígitos.`;
}

// Abrir un caso (HU-015, maqueta 02): el formulario a la izquierda y, a la derecha, la vista
// previa del registro de apertura que inicia la cadena de custodia. Lo abren el abogado y, en una
// cuenta independiente, su responsable (RN-008, ADR-062); la API también lo exige.
export function NewCasePage() {
  const me = useOutletContext<Me>();

  return (
    <div className={styles.screen}>
      <title>{pageTitle("Abrir un caso")}</title>
      <meta name="robots" content="noindex" />
      {canOpenCases(me.organization) ? (
        <NewCaseForm me={me} />
      ) : (
        <div className={styles.denied}>
          <PageHeader title="Abrir un caso" />
          {me.organization?.role === "owner" &&
          me.organization.kind === "firm" ? (
            <>
              {/* Quien dirige la firma no abre casos (ADR-062): se le dice por qué y cómo
                  seguir, en vez del aviso genérico de permisos. */}
              <Notice tone="info">
                <p>
                  En una firma, los casos los abren sus abogados. Invítelos
                  desde Equipo y podrá seguir su trabajo desde el inicio.
                </p>
              </Notice>
              <div>
                <ButtonLink to={ROUTES.members} size="sm">
                  Invitar a su equipo
                </ButtonLink>
              </div>
            </>
          ) : (
            <>
              <Notice tone="error">
                <p>{NOT_ALLOWED}</p>
              </Notice>
              <div>
                <ButtonLink to={ROUTES.app} variant="secondary" size="sm">
                  Volver al inicio
                </ButtonLink>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function NewCaseForm({ me }: { me: Me }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const organization = me.organization?.id ?? "";
  const [initial] = useState(() => readNewCaseDraft(me.id, organization));
  const [title, setTitle] = useState(initial?.title ?? "");
  const [filing, setFiling] = useState(initial?.filing ?? "");
  const [practiceArea, setPracticeArea] = useState<PracticeArea | "">(
    initial?.practiceArea ?? "",
  );
  const [internalReference, setInternalReference] = useState(
    initial?.internalReference ?? "",
  );
  const [court, setCourt] = useState(initial?.court ?? "");
  useEffect(() => {
    saveNewCaseDraft(me.id, organization, {
      title,
      filing,
      practiceArea,
      internalReference,
      court,
    });
  }, [
    me.id,
    organization,
    title,
    filing,
    practiceArea,
    internalReference,
    court,
  ]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [verifying, setVerifying] = useState(false);
  // El botón se deshabilita al enviar, pero un doble clic llega antes de que React lo pinte:
  // esta marca descarta el segundo envío (punto de revisión 3).
  const submitting = useRef(false);
  const submittedDraft = useRef<NewCaseDraft | null>(null);
  const failureRef = useRef<HTMLDivElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const fieldToFocus = useRef<RefObject<
    HTMLInputElement | HTMLSelectElement | null
  > | null>(null);

  const titleRef = useRef<HTMLInputElement>(null);
  const filingRef = useRef<HTMLInputElement>(null);
  const practiceAreaRef = useRef<HTMLSelectElement>(null);
  const referenceRef = useRef<HTMLInputElement>(null);
  const courtRef = useRef<HTMLInputElement>(null);
  const refs: Record<
    FieldKey,
    RefObject<HTMLInputElement | HTMLSelectElement | null>
  > = {
    title: titleRef,
    filingNumber: filingRef,
    practiceArea: practiceAreaRef,
    internalReference: referenceRef,
    court: courtRef,
  };

  const titleHelpId = useId();
  const filingHelpId = useId();
  const courtListId = useId();
  // Reconocer en vez de recordar: los despachos que la persona ya escribió en sus casos se
  // ofrecen al escribir, con la misma ortografía, en lugar de pedírselos de memoria.
  const recentCases = useQuery(
    listCasesOptions({ query: { status: "all", limit: 50 } }),
  );
  const knownCourts = [
    ...new Set(
      (recentCases.data?.items ?? [])
        .map((item) => item.court?.trim())
        .filter((name): name is string => Boolean(name)),
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));

  const digits = normalizeFilingNumber(filing);
  const filingValid = isValidFilingNumber(digits);
  // Con el radicado repetido, el formato es correcto pero el aviso verde lo contradiría.
  const filingOk = filingValid && !errors.filingNumber;
  const ready = title.trim().length > 0 && (!digits || filingValid);

  const create = useMutation({
    ...createCaseMutation(),
    onSuccess: (created) => {
      if (submittedDraft.current)
        clearNewCaseDraft(me.id, organization, submittedDraft.current);
      // El libro de casos y el conteo del menú ya no están al día: se vuelven a pedir.
      void queryClient.invalidateQueries({
        queryKey: [{ _id: listCasesQueryKey()[0]._id }],
      });
      void navigate(ROUTES.caseDetail(created.id), {
        state: { justOpened: true },
      });
    },
    onError: (error) => {
      const { status, type, detail, requestId } = apiProblem(error);
      if (status === 409 && type === FILING_NUMBER_TAKEN_PROBLEM) {
        showFieldErrors({ filingNumber: CASE_MESSAGES.filingNumberTaken });
        return;
      }
      if (status === 422) {
        const fieldErrors = fieldErrorsFrom(error);
        if (Object.keys(fieldErrors).length > 0) {
          showFieldErrors(fieldErrors);
          return;
        }
      }
      // El 503 de KMS trae su propio texto; otro 503 (la base caída) muestra el detalle que
      // mande la API o, sin él, el error del sistema.
      if (status === 503 && detail === CASE_MESSAGES.keysUnavailable) {
        setFailure({ kind: "message", text: CASE_MESSAGES.keysUnavailable });
        return;
      }
      if ((status === 403 || status === 409 || status === 503) && detail) {
        setFailure({ kind: "message", text: detail });
        return;
      }
      setFailure({ kind: "system", requestId });
    },
    onSettled: () => {
      submitting.current = false;
    },
  });

  // Un aviso de error recibe el foco para que el teclado y el lector lo encuentren.
  useEffect(() => {
    if (failure) failureRef.current?.focus();
  }, [failure]);

  useEffect(() => {
    fieldToFocus.current?.current?.focus();
    fieldToFocus.current = null;
  }, [errors]);

  function showFieldErrors(next: FieldErrors) {
    const first = FIELD_ORDER.find((key) => next[key]);
    fieldToFocus.current = first ? refs[first] : null;
    setErrors(next);
  }

  function clearError(key: FieldKey) {
    if (!errors[key]) return;
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function validate(): FieldErrors {
    const found: FieldErrors = {};
    const cleanTitle = title.trim();
    if (!cleanTitle || cleanTitle.length > TITLE_MAX_LENGTH) {
      found.title = CASE_MESSAGES.title;
    }
    if (digits && !filingValid) {
      found.filingNumber = CASE_MESSAGES.invalidFilingNumber;
    }
    if (internalReference.trim().length > REFERENCE_MAX_LENGTH) {
      found.internalReference = CASE_MESSAGES.internalReference;
    }
    if (court.trim().length > COURT_MAX_LENGTH) {
      found.court = CASE_MESSAGES.court;
    }
    return found;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || create.isPending) return;
    // Con el correo sin verificar, la API respondería 403: el botón explica por qué antes.
    if (!me.email_verified) {
      setVerifying(true);
      return;
    }
    setFailure(null);
    const found = validate();
    if (Object.keys(found).length > 0) {
      showFieldErrors(found);
      return;
    }
    setErrors({});
    const body: CaseCreate = { title: title.trim() };
    if (digits) body.filing_number = digits;
    if (practiceArea) body.practice_area = practiceArea;
    if (internalReference.trim()) {
      body.internal_reference = internalReference.trim();
    }
    if (court.trim()) body.court = court.trim();
    submitRef.current?.focus();
    submitting.current = true;
    submittedDraft.current = readNewCaseDraft(me.id, organization);
    create.mutate({ body });
  }

  const role = me.organization?.role;
  const openedBy = role
    ? `${me.full_name} (${ROLE_LABELS[role]})`
    : me.full_name;

  return (
    <>
      <div className={styles.compose}>
        <div className={styles.formPanel}>
          <PageHeader title="Abrir un caso" />
          <form
            className={styles.form}
            aria-label="Abrir un caso"
            noValidate
            onSubmit={handleSubmit}
          >
            <fieldset className={styles.group} disabled={create.isPending}>
              <legend className={styles.legend}>Datos del caso</legend>
              <Field
                ref={titleRef}
                label="Título del caso"
                name="titulo"
                required
                autoComplete="off"
                maxLength={TITLE_MAX_LENGTH}
                value={title}
                error={errors.title}
                // El error reemplaza la ayuda (especificación de identidad, sección 7).
                describedBy={errors.title ? undefined : titleHelpId}
                onChange={(event) => {
                  setTitle(event.target.value);
                  clearError("title");
                }}
              >
                {!errors.title && (
                  <p id={titleHelpId} className={styles.help}>
                    <span>Así lo verá su equipo en la lista de casos.</span>
                    <span className={styles.counter}>
                      {`${title.length} de ${TITLE_MAX_LENGTH}`}
                    </span>
                  </p>
                )}
              </Field>

              <div className={styles.pair}>
                <Select
                  ref={practiceAreaRef}
                  label="Especialidad (opcional)"
                  name="especialidad"
                  value={practiceArea}
                  options={PRACTICE_AREA_OPTIONS}
                  error={errors.practiceArea}
                  onChange={(event) => {
                    setPracticeArea(event.target.value as PracticeArea | "");
                    clearError("practiceArea");
                  }}
                />
                <Field
                  ref={referenceRef}
                  label="Referencia interna (opcional)"
                  name="referencia"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={REFERENCE_MAX_LENGTH}
                  value={internalReference}
                  error={errors.internalReference}
                  help="Su código, por ejemplo RA-2026-031."
                  onChange={(event) => {
                    setInternalReference(event.target.value);
                    clearError("internalReference");
                  }}
                />
              </div>
            </fieldset>

            <fieldset className={styles.group} disabled={create.isPending}>
              <legend className={styles.legend}>
                Proceso judicial{" "}
                <span className={styles.legendNote}>
                  Si el caso ya está en un juzgado
                </span>
              </legend>
              <Field
                ref={filingRef}
                label="Número de radicación (opcional)"
                name="radicado"
                autoComplete="off"
                inputMode="numeric"
                spellCheck={false}
                maxLength={FILING_INPUT_MAX_LENGTH}
                value={filing}
                error={errors.filingNumber}
                describedBy={errors.filingNumber ? undefined : filingHelpId}
                onChange={(event) => {
                  const next = event.target.value;
                  setFiling(next);
                  const nextDigits = normalizeFilingNumber(next);
                  // El error de formato se va cuando el radicado queda bien; el de repetido, con
                  // cualquier cambio.
                  if (
                    errors.filingNumber === CASE_MESSAGES.filingNumberTaken ||
                    !nextDigits ||
                    isValidFilingNumber(nextDigits)
                  ) {
                    clearError("filingNumber");
                  }
                }}
                onBlur={() => {
                  if (digits && !filingValid) {
                    setErrors((current) => ({
                      ...current,
                      filingNumber: CASE_MESSAGES.invalidFilingNumber,
                    }));
                  }
                }}
              >
                {digits && (
                  <div
                    className={styles.breakdown}
                    role="group"
                    aria-label="Partes del número de radicación"
                  >
                    <FilingNumber
                      digits={digits.slice(0, FILING_LENGTH)}
                      breakdown
                    />
                  </div>
                )}
                {!errors.filingNumber && (
                  <p
                    id={filingHelpId}
                    className={styles.help}
                    data-tone={filingOk ? "ok" : undefined}
                  >
                    {filingOk && (
                      <CirculoVistoIcon size={16} aria-hidden="true" />
                    )}
                    <span>{filingHelp(digits)}</span>
                  </p>
                )}
              </Field>

              <Field
                ref={courtRef}
                label="Despacho (opcional)"
                name="despacho"
                autoComplete="off"
                maxLength={COURT_MAX_LENGTH}
                value={court}
                error={errors.court}
                list={knownCourts.length > 0 ? courtListId : undefined}
                help={
                  knownCourts.length > 0
                    ? "Elija uno de sus despachos o escriba otro."
                    : "Por ejemplo, Juzgado 3 Laboral del Circuito de Bogotá."
                }
                onChange={(event) => {
                  setCourt(event.target.value);
                  clearError("court");
                }}
              />

              {knownCourts.length > 0 && (
                <datalist id={courtListId}>
                  {knownCourts.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              )}
            </fieldset>

            <p className={styles.privacy}>
              <EscudoAlertaIcon size={16} aria-hidden="true" />
              <span>
                No escriba aquí datos sensibles ni más nombres de los
                necesarios. Estos campos los ve todo el equipo del caso.
              </span>
            </p>

            {failure && (
              <Notice tone="error" ref={failureRef}>
                {failure.kind === "message" ? (
                  <p>{failure.text}</p>
                ) : (
                  <SystemError requestId={failure.requestId} />
                )}
              </Notice>
            )}

            <div className={styles.actions}>
              <div className={styles.review}>
                <a href="#registro-apertura">Revisar el registro de apertura</a>
                <p className={styles.note}>
                  Usted quedará como miembro del caso.
                </p>
              </div>
              <div className={styles.buttons}>
                <ButtonLink
                  to={ROUTES.cases}
                  variant="secondary"
                  size="sm"
                  aria-disabled={create.isPending || undefined}
                  onClick={(event) => {
                    if (submitting.current || create.isPending)
                      event.preventDefault();
                  }}
                >
                  Cancelar
                </ButtonLink>
                <Button
                  ref={submitRef}
                  id="confirmar-apertura"
                  type="submit"
                  size="sm"
                  busy={create.isPending}
                  keepFocusWhileBusy
                >
                  {create.isPending ? "Abriendo el caso" : "Abrir el caso"}
                </Button>
              </div>
            </div>
          </form>
        </div>

        <div className={styles.previewPanel}>
          <OpeningRecordPreview
            id="registro-apertura"
            title={title.trim()}
            filingNumber={filingValid ? digits : undefined}
            internalReference={internalReference.trim() || undefined}
            practiceArea={
              practiceArea ? PRACTICE_AREA_LABELS[practiceArea] : undefined
            }
            court={court.trim() || undefined}
            openedBy={openedBy}
            organization={me.organization?.name ?? ""}
            ready={ready}
          />
          <a className={styles.backToForm} href="#confirmar-apertura">
            Volver a la apertura
          </a>
        </div>
      </div>

      <VerifyEmailDialog
        email={me.email}
        open={verifying}
        onClose={() => setVerifying(false)}
      />
    </>
  );
}
