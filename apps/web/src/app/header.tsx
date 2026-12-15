import Image from "next/image";

import icon from "../../../../assets/brand/icon.png";
import { signInPath } from "../server/identity-mode";
import { Account } from "./account";
import { CommandMenu } from "./command-menu";
import { CompanyName } from "./company-name";
import styles from "./header.module.css";
import { HeaderRow } from "./header-row";
import { Nav } from "./nav";

// The office's header, the top row of its navy block (the screen's title row is the second,
// page-header.tsx): D'Sierra's mark at 32 px on its white tile and the company's name as
// Settings holds it (company-name.tsx), the role's screens as tabs (nav.tsx), the search
// drawn as a field (command-menu.tsx) and the signed-in person. What gives way when they
// do not fit one row is header-row.tsx's. The asset is imported from its one home in
// assets/brand, never copied. Which sign-in the person is sent to is this server's
// identity mode, read per request (server/identity-mode.ts).
export function Header() {
  return (
    <header className={styles.header}>
      <HeaderRow>
        <span className={styles.mark}>
          <Image src={icon} alt="" width={32} height={32} priority />
        </span>
        <CompanyName className={`heading ${styles.wordmark}`} />
        <Nav />
        <CommandMenu />
        <Account signInHref={signInPath(process.env)} />
      </HeaderRow>
    </header>
  );
}
