import { useEffect, useMemo, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { defectsApi, type DefectType } from "./api";
import Logo from "./Logo";
import KeyPrompt from "./KeyPrompt";
import CaseList from "./CaseList";
import CaseView from "./CaseView";
import NewCaseForm from "./NewCaseForm";
import { ErrorNote, errorText } from "./ui";

const KEY = "casting_defects_key";

export default function App() {
  const [key, setKey] = useState(() => sessionStorage.getItem(KEY));
  if (!key) return <KeyPrompt onSave={(k) => { sessionStorage.setItem(KEY, k); setKey(k); }} />;
  return (
    <>
      <header className="border-b border-neutral-300 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a href="#/" className="flex items-center gap-4 sm:gap-5">
            <Logo className="h-10 sm:h-12" />
            <span className="border-l border-neutral-300 pl-4 font-display text-base font-medium leading-tight sm:pl-5 sm:text-xl">Casting Defects</span>
          </a>
          <button onClick={() => { sessionStorage.removeItem(KEY); setKey(null); }} className="flex items-center gap-1.5 rounded p-1.5 text-sm text-neutral-600 hover:text-ink">
            <KeyRound className="h-4 w-4" aria-hidden /><span className="sr-only sm:not-sr-only">Change key</span>
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8"><Pages accessKey={key} /></main>
    </>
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
  if (!types) return <Loader2 className="mx-auto mt-16 h-6 w-6 animate-spin text-brand-text" aria-label="Loading" />;

  const route = hash.match(/^#\/cases\/(new|\d+)$/)?.[1];
  if (route === "new") return <NewCaseForm api={api} types={types} />;
  if (route) return <CaseView key={route} api={api} types={types} id={Number(route)} />;
  return <CaseList api={api} types={types} />;
}
