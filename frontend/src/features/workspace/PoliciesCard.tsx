import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type RefObject, useRef, useState } from "react";

import {
  getPoliciesOptions,
  getPoliciesQueryKey,
  putPoliciesMutation,
} from "../../api/generated/@tanstack/react-query.gen.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Checkbox } from "../../components/ui/Checkbox.tsx";
import { Notice } from "../../components/ui/Notice.tsx";
import { Panel } from "../../components/ui/Panel.tsx";
import { Select } from "../../components/ui/Select.tsx";
import { apiProblem } from "../auth/apiProblem.ts";
import styles from "./PoliciesCard.module.css";

const SESSION_OPTIONS = [1, 3, 7, 14].map((days) => ({
  value: String(days),
  label: days === 1 ? "1 día" : `${days} días`,
}));

// Políticas del despacho: dos decisiones que afectan a todo el equipo. Las ve quien gestiona el
// despacho y solo el propietario las cambia. Cada cambio queda en la auditoría de seguridad.
export function PoliciesCard({ canEdit }: { canEdit: boolean }) {
  const policies = useQuery(getPoliciesOptions());
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [saved, setSaved] = useState(false);

  return (
    <Panel title="Políticas del despacho" titleRef={titleRef}>
      {policies.isPending && <p role="status">Cargando las políticas</p>}
      {(policies.isError || (policies.isSuccess && !policies.data)) && (
        <div className={styles.retry}>
          <Notice tone="error">
            <p>No pudimos consultar las políticas del despacho.</p>
          </Notice>
          <Button
            variant="secondary"
            size="sm"
            busy={policies.isFetching}
            onClick={() => {
              titleRef.current?.focus();
              void policies.refetch();
            }}
          >
            Reintentar políticas
          </Button>
        </div>
      )}
      {policies.data && (
        <PoliciesForm
          key={`${policies.data.session_days}-${policies.data.require_two_factor}`}
          session={policies.data.session_days}
          requireTwoFactor={policies.data.require_two_factor ?? false}
          canEdit={canEdit}
          titleRef={titleRef}
          saved={saved}
          setSaved={setSaved}
        />
      )}
    </Panel>
  );
}

function PoliciesForm({
  session,
  requireTwoFactor,
  canEdit,
  titleRef,
  saved,
  setSaved,
}: {
  session: number;
  requireTwoFactor: boolean;
  canEdit: boolean;
  titleRef: RefObject<HTMLHeadingElement | null>;
  saved: boolean;
  setSaved: (value: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [days, setDays] = useState(String(session));
  const [required, setRequired] = useState(requireTwoFactor);
  const [error, setError] = useState<string>();
  const submitRef = useRef<HTMLButtonElement>(null);

  const save = useMutation({
    ...putPoliciesMutation(),
    onSuccess: async () => {
      if (document.activeElement === submitRef.current)
        titleRef.current?.focus();
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: getPoliciesQueryKey() });
    },
    onError: (failure) => {
      if (document.activeElement === submitRef.current)
        titleRef.current?.focus();
      const { status, detail } = apiProblem(failure);
      setRequired(requireTwoFactor);
      setError(
        status === 409
          ? (detail ?? "No pudimos guardar las políticas.")
          : "No pudimos guardar las políticas.",
      );
    },
  });

  const unchanged = days === String(session) && required === requireTwoFactor;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending || unchanged || !canEdit) return;
    setSaved(false);
    setError(undefined);
    submitRef.current?.focus();
    save.mutate({
      body: {
        session_days: Number(days),
        require_two_factor: required,
      },
    });
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <Select
        label="Duración de la sesión"
        value={days}
        onChange={(event) => {
          setDays(event.target.value);
          setSaved(false);
          setError(undefined);
        }}
        options={SESSION_OPTIONS}
        disabled={!canEdit || save.isPending}
        help="Cuánto puede pasar antes de que le pidan ingresar de nuevo a cualquier persona del equipo. Solo cuenta para los ingresos nuevos."
      />
      <Checkbox
        checked={required}
        disabled={!canEdit || save.isPending}
        onChange={(event) => {
          setRequired(event.target.checked);
          setSaved(false);
          setError(undefined);
        }}
      >
        Exigir la verificación en dos pasos a todo el equipo
      </Checkbox>
      <p className={styles.hint}>
        Quien no la tenga solo podrá activarla al ingresar. Usted debe tenerla
        activa antes de exigirla.
      </p>
      {!canEdit && (
        <p className={styles.hint}>
          Solo la persona propietaria puede cambiar estas políticas.
        </p>
      )}
      {error && (
        <Notice tone="error">
          <p>{error}</p>
        </Notice>
      )}
      {saved && <Notice tone="success">Guardamos las políticas.</Notice>}
      {canEdit && (
        <Button
          ref={submitRef}
          type="submit"
          busy={save.isPending}
          keepFocusWhileBusy
          disabled={unchanged}
        >
          {save.isPending ? "Guardando" : "Guardar políticas"}
        </Button>
      )}
    </form>
  );
}
