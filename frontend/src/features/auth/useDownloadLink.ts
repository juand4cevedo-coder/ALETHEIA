import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import { apiProblem } from "./apiProblem.ts";
import { tokenFromHash } from "./linkToken.ts";

type DownloadState<T> =
  | { kind: "checking" }
  | { kind: "ready"; info: T }
  | { kind: "expired" }
  | { kind: "error" };

export function useDownloadLink<T>(
  inspect: (token: string, signal: AbortSignal) => Promise<T>,
) {
  const location = useLocation();
  const navigate = useNavigate();
  const incoming = tokenFromHash(location.hash);
  const [token, setToken] = useState(incoming);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<DownloadState<T>>(
    token ? { kind: "checking" } : { kind: "expired" },
  );

  if (incoming && incoming !== token) {
    setToken(incoming);
    setState({ kind: "checking" });
  }

  useEffect(() => {
    if (incoming) {
      void navigate(location.pathname + location.search, { replace: true });
    }
  }, [incoming, location.pathname, location.search, navigate]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    void inspect(token, controller.signal).then(
      (info) => {
        if (!controller.signal.aborted) setState({ kind: "ready", info });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          kind: apiProblem(error).status === 404 ? "expired" : "error",
        });
      },
    );
    return () => controller.abort();
  }, [token, inspect, attempt]);

  function retry() {
    if (state.kind !== "error") return;
    setState({ kind: "checking" });
    setAttempt((current) => current + 1);
  }

  return { state, token, retry };
}
