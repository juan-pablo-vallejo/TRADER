// The office's WhatsApp, where a page says to ask the office: WhatsApp's own logo, its name
// for a screen reader the act itself. A chat with D'Sierra's number and nothing written in
// it: what a person typed on the page is theirs. Drawn only where there is a number.
import { WhatsAppMark } from "./whatsapp-mark";

export function AskOffice({
  href,
  label,
  className,
}: {
  href: string;
  label: string;
  className: string | undefined;
}) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      <WhatsAppMark label={label} height={22} />
    </a>
  );
}
