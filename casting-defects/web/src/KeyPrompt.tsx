import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import Logo from "./Logo";
import { inputCls, primaryBtn } from "./ui";

export default function KeyPrompt({ onSave }: { onSave: (key: string) => void }) {
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[minmax(420px,2fr)_3fr]">
      <form
        onSubmit={(e) => { e.preventDefault(); onSave(key.trim()); }}
        className="flex w-full max-w-md flex-col justify-center gap-8 px-6 py-12 sm:px-12 lg:max-w-none"
      >
        <Logo className="h-20 self-start" />
        <div className="max-w-sm">
          <label htmlFor="key" className="mb-1.5 block text-sm font-medium">Access key</label>
          <div className="relative">
            <input id="key" autoFocus type={show ? "text" : "password"} value={key} onChange={(e) => setKey(e.target.value)} className={`${inputCls} pr-11`} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide key" : "Show key"} className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-2 text-iron hover:text-ink">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p className="mt-1.5 text-sm text-neutral-600">Your administrator can give you the key.</p>
          <button disabled={!key.trim()} className={`${primaryBtn} mt-5 w-full`}>Open Casting Defects</button>
        </div>
      </form>
      <div className="hidden items-end bg-brand p-14 lg:flex">
        <h1 className="max-w-xl text-6xl font-bold leading-[1.02] text-ink">Find the cause, fix it, and prove it stays fixed.</h1>
      </div>
    </div>
  );
}
