// Who on the People list already holds an address, so a refusal of it as taken names
// them: the invite form's and the person's panel's. Digits alone are compared, the last
// ten; an email in any case. Pure.
type Person = {
  id: string;
  name: string;
  email: string | null;
  signInPhone: string | null;
};

const digits = (value: string | null) => (value ?? "").replace(/\D/g, "").slice(-10);

export function holderOf(
  people: readonly Person[],
  kind: "email" | "phone",
  typed: string,
  // The person the address is being given to: never named as its holder.
  except?: string,
): string | undefined {
  const value = typed.trim();
  if (value === "" || (kind === "phone" && digits(value) === "")) return undefined;
  const holds =
    kind === "email"
      ? (p: Person) => p.email?.toLowerCase() === value.toLowerCase()
      : (p: Person) => digits(p.signInPhone) === digits(value);
  return people.find((p) => p.id !== except && holds(p))?.name;
}
