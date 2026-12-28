"use client";

// The language, in Settings and in a worker's Me. Kept on this browser and changed at once:
// no part of the record a form writes, so it stands outside any form and says so.
import controls from "../../controls.module.css";
import { Field } from "../../field";
import { useStrings } from "../../i18n";
import { LANGUAGES, type Language } from "../../i18n/language";

export function LanguageField({ className }: { className?: string }) {
  const { t, language, setLanguage } = useStrings();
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
        onChange={(e) => setLanguage(e.target.value as Language)}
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
