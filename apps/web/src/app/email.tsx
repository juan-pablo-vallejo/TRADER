// An email, in a list or among a person's facts. To a browser it is one long word, and one of
// a usual length is kept so in a column of its own (table.module.css, .email): a name beside
// it takes a second line first. Any other, and any in a narrow window, may take one after its
// @ or one of its dots, so that no email pushes a table past the page or is cut at its last
// letter. What is found, copied or read out is the address itself.
import { Fragment } from "react";

import table from "./table.module.css";

// The most letters of a usual one: a table in a window of 1,024 px has the room for them.
const USUAL = 32;

export function Email({ address }: { address: string }) {
  return (
    <span className={address.length <= USUAL ? table.email : undefined}>
      {address.split(/([@.])/).map((part, i) =>
        i % 2 === 0 ? (
          part
        ) : (
          <Fragment key={i}>
            {part}
            <wbr />
          </Fragment>
        ),
      )}
    </span>
  );
}
