import { useEffect, useMemo, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { defectsApi, type DefectType } from "./api";
import KeyPrompt from "./KeyPrompt";
import CaseList from "./CaseList";
import CaseView from "./CaseView";
import NewCaseForm from "./NewCaseForm";
import { ErrorNote, errorText } from "./ui";

const KEY = "casting_defects_key";

export default function App() {
  const [key, setKey] = useState(() => sessionStorage.getItem(KEY));
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 to-blue-50">
      {!key && <KeyPrompt onSave={(k) => { sessionStorage.setItem(KEY, k); setKey(k); }} />}
      <header className="bg-isc-navy shadow">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <a href="#/" className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-sm font-extrabold text-isc-navy">ISC</span>
            <span>
              <span className="block text-sm font-bold leading-none text-white">Casting Defects</span>
              <span className="text-xs text-blue-300">Indo Shell Cast Pvt. Ltd.</span>
            </span>
          </a>
          <button onClick={() => { sessionStorage.removeItem(KEY); setKey(null); }} className="flex items-center gap-1.5 text-xs text-blue-300 transition hover:text-white">
            <KeyRound className="h-3.5 w-3.5" />Change Key
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">{key && <Pages accessKey={key} />}</main>
    </div>
  );
}

/** Routes: #/ (list), #/cases/new, #/cases/<id> */
function Pages({ accessKey }: { accessKey: string }) {
  const api = useMemo(() => defectsApi(accessKey), [accessKey]);
  const [hash, setHash] = useState(location.hash);
  const [types, setTypes] = useState<DefectType[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const onChange = () => { setHash(location.hash); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  useEffect(() => {
    setError("");
    api.types().then(setTypes).catch((e) => setError(errorText(e)));
  }, [api]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!types) return <Loader2 className="mx-auto mt-16 h-6 w-6 animate-spin text-isc-blue" aria-label="Loading" />;

  const route = hash.match(/^#\/cases\/(new|\d+)$/)?.[1];
  if (route === "new") return <NewCaseForm api={api} types={types} />;
  if (route) return <CaseView key={route} api={api} types={types} id={Number(route)} />;
  return <CaseList api={api} types={types} />;
}
