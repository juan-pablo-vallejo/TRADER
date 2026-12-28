"use client";

// The language, in Settings and in a worker's Me. Kept on this browser and changed at once:
// no part of the record a form writes, so it stands outside any form and says so.
import controls from "../../controls.module.css";
import { Field } from "../../field";
import { useStrings } from "../../i18n";
import { LANGUAGES, type Language } from "../../i18n/language";
import { useTypedEarly } from "../../use-typed-early";

export function LanguageField({ className }: { className?: string }) {
  const { t, language, setLanguage } = useStrings();
  const choose = (chosen: string) => setLanguage(chosen as Language);
  useTypedEarly({ language: "profile-language" }, (early) => {
    if (early.language !== undefined) choose(early.language);
  });
  return (
    <Field
      id="profile-language"
      label={t.language}
      hint={t.settings.languageApplies}
      className={className}
    >
      <select
        id="profile-language"
        className={controls.select}
        value={language}
        onChange={(e) => choose(e.target.value)}
      >
        {LANGUAGES.map((l) => (
          <option key={l} value={l} lang={l}>
            {t.languages[l]}
          </option>
        ))}
      </select>
    </Field>
  );
}
