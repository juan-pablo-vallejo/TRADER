// Add an email (src/ui/add-email.tsx) at its second step, drawn with no phone beneath it
// (drawn.ts): the code's page opens said aloud and ready to be typed in, and what was pressed
// twice for the code types nothing.
import type * as React from "react";
import { expect, it, vi } from "vitest";

const said = vi.hoisted(() => vi.fn());
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  ...(await import("./drawn")).hooks,
}));
vi.mock("react-native", () => ({ StyleSheet: { create: (styles: unknown) => styles } }));
vi.mock("../src/feedback", () => ({ announce: said, felt: () => undefined }));
vi.mock("../src/i18n", async () => {
  const { en } = await import("../src/i18n/en");
  return {
    useSpeech: () => "en-US",
    useStrings: () => ({ t: en, language: "en", setLanguage: () => undefined }),
  };
});
vi.mock("../src/sync/provider", () => ({
  useSync: () => ({ heard: <T>(answer: Promise<T>) => answer }),
}));
vi.mock("../src/ui/controls", () => ({
  Button: "Button",
  Labelled: "Labelled",
  text: {},
}));
vi.mock("../src/ui/field", () => ({ Field: "Field", Whole: "Whole" }));
vi.mock("../src/ui/notice", () => ({ Notice: "Notice" }));
vi.mock("../src/ui/sheet", () => ({ Sheet: "Sheet", SheetPage: "SheetPage" }));
vi.mock("../src/ui/text", () => ({ Text: "Text" }));

import type { Api } from "../src/api";
import { en } from "../src/i18n/en";
import { AddEmail } from "../src/ui/add-email";
import { drawn } from "./drawn";

it("opens the code's step in its field, said aloud, deaf to a second quick press", async () => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  const api = {
    me: { sendEmailCode: { mutate: () => Promise.resolve({ result: "sent" }) } },
  } as unknown as Api;
  const page = drawn(AddEmail, {
    api,
    visible: true,
    onAdded: () => undefined,
    onClose: () => undefined,
  });
  page.part("add-email-address").props.onChangeText("Luis@Demo.Invalid ");
  await page.settle();
  page.part("add-email-sheet").props.form.act.onPress();
  await page.settle();
  const code = () => page.part("add-email-code").props;
  expect(code().autoFocus).toBe(true);
  expect(said).toHaveBeenCalledExactlyOnceWith(
    en.addEmail.codeTitle("luis@demo.invalid").replace("\n", " "),
  );
  // The keypad came up under the finger.
  vi.setSystemTime(Date.now() + 499);
  code().onChangeText("5");
  await page.settle();
  expect(code().value).toBe("");
  vi.setSystemTime(Date.now() + 1);
  code().onChangeText("5");
  await page.settle();
  expect(code().value).toBe("5");
});
