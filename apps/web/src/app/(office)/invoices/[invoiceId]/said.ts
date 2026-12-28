// What the invoice's page says once an act changed it into another view (issued, voided): said
// under its title, where the view that did it no longer stands.
import { createContext } from "react";

export const Said = createContext<(text: string) => void>(() => {});
