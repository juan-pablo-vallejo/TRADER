// The privacy policy and the terms, as content: the words in English and Spanish, in one
// file, so the pages' code never changes when the words do.
//
// The words change only with the owner's approval: a change sets `APPROVED` back to false
// until he approves it, and while it is false both pages say at the top that they are a
// draft (legal.test.ts holds it true). Three things are the owner's and are not invented
// here: who operates TRADER (the legal name), how to reach them about privacy, and any clause a lawyer wants (liability,
// governing law), of which there is none. A part left null draws a line saying it is
// still to come, on the draft only.
//
// The policy says what the product does and no more. Each sentence below is held to the
// code: a location stamp at each clock tap unless switched off (apps/mobile/src/location.ts,
// packages/api/src/sync/scope.ts), error reports to Sentry (apps/web/src/server/reporter.ts
// and, for the phone, apps/mobile/src/report.ts), sign-in by Clerk (a code, or Google: (auth)/sign-in), invoice and invitation email by
// Resend (packages/api, invoices/send.ts and people/invitation.ts),
// reminders that never leave the phone (apps/mobile/src/reminders.tsx), the clock by
// notification that the phone alone watches for and that writes nothing until its tap
// (apps/mobile/src/sync/arrival.ts), a jobsite's address looked up at Google by the server
// (packages/api/src/jobs/places.ts), no analytics.
// The city on a phone's report is Sentry's own doing: it looks up the connection's
// address as the report arrives and stores the place, not the address (a Sentry report,
// read 2026-11-22).
import type { Language } from "../i18n/language";

export const APPROVED = true;
// The day the words below last changed.
export const LAST_CHANGED = "2026-12-16";

// The legal name of whoever operates TRADER, and where a person writes about privacy.
export const OPERATOR: string | null = "JPTEQ LLC";
export const PRIVACY_CONTACT: string | null = "privacy@jpteq.app";

// `id` is the part's own, the same in both languages: what a link to it names.
type Section = { id: string; heading: string; paragraphs: string[] };
export type Document = { title: string; intro: string; sections: Section[] };

export const PRIVACY: Record<Language, Document> = {
  en: {
    title: "Privacy policy",
    intro:
      "TRADER is a work tool: a painting contractor's crew sees its week and clocks in and out on a phone, and the contractor's office schedules the crew, reads the hours and invoices its customers. This page says what TRADER records about you, why, and who else handles it. It records nothing else.",
    sections: [
      {
        id: "records",
        heading: "Whose records these are",
        paragraphs: [
          "Your company, the contractor that invited you, decides who is in TRADER and what is recorded for its business. The records are your company's. TRADER's operator keeps them on your company's behalf and does not use them for anything else.",
          "Nobody in one company can see anything of another company.",
        ],
      },
      {
        id: "recorded",
        heading: "What is recorded",
        paragraphs: [
          "About you, from your office: your name, the mobile number or the email you sign in with, whichever the office gave, and whether you are a worker or an admin. You can add a contact phone yourself.",
          "Your schedule: the shifts the office plans for you.",
          "Your hours: each time you clock in, clock out, switch jobsite, start a break or end one, the app records that it happened, on which jobsite, the time on your phone and the time the office's system received it, and whether the phone had a connection. These entries are never edited or deleted. If one is wrong, the office adds a correcting entry beside it, and both stay.",
          "For the office's own work: its customers' names and contact details, its jobsites and their addresses, its invoices and the payments it notes on them.",
        ],
      },
      {
        id: "location",
        heading: "Location",
        paragraphs: [
          "At the moment you tap to clock in, clock out, switch jobsite, or start or end a break, the app records where the phone is: one position, with how accurate it is. The app does not follow you between taps, and nothing about where you are is sent anywhere except with an entry you make.",
          "The clock by notification is off until your office turns it on for you and you then allow it on your phone, and it needs Face ID or fingerprint sign-in. With it on, your phone itself watches for the jobsites of your shifts of today and tomorrow, also while the app is closed. When you reach one in your shift's hours, or leave it while on the clock, the phone shows you a notification. Arriving and leaving are not recorded and are not sent to your office or to anyone: nothing leaves the phone until you tap the notification and confirm with Face ID or your fingerprint, and then it is one entry with its one position, like any other tap. Your office can turn it off, and you can stop it in the phone's settings at any time; the clock works without it.",
          "The position is kept with the entry so the office can tell whether a tap was at the jobsite. The office sees a mark on an entry that had no location or was away from the jobsite; it is not shown a map of where you were.",
          "Your office can switch location off for the whole company or for you alone, and the app then neither asks for a location nor records one, and the clock by notification is off. You can also refuse the phone's location permission: the clock still works, and your entries are marked as having no location.",
          "An admin can also set a jobsite's location from where their own phone is. That position is saved as the jobsite's place, not as a record about the admin.",
        ],
      },
      {
        id: "reminders",
        heading: "Reminders",
        paragraphs: [
          "If you turn reminders on, your phone reminds you when a shift starts and when it ends and, with the clock by notification on, when you reach or leave the jobsite. The phone sets these for itself from your schedule. They are not sent from a server and never leave the phone.",
        ],
      },
      {
        id: "services",
        heading: "Who else handles it",
        paragraphs: [
          "TRADER runs on services from other companies, each doing one job and receiving only what that job needs:",
          "Clerk signs you in: it receives your mobile number or email and sends the code you type.",
          "The app and the office keep, on your own device, the mobile number or email you last signed in with, to offer it the next time. It is not sent anywhere from there, and choosing a different number or email removes it.",
          "If you turn on Face ID or fingerprint sign-in in the app, or add a passkey in the office, your face or fingerprint never leaves your device: Clerk receives only a public key your device made, which lets it recognize that device. A passkey may be kept by your device's own password manager, under its maker's terms.",
          "If you choose to sign in with Google or with Apple, that company confirms your email address to Clerk, and learns that you signed in to TRADER, under its own terms.",
          "Vercel runs the office's website and the system the app talks to, and Neon holds the database where the records are kept.",
          "Resend delivers an invoice by email when the office sends one, and an invitation when the office emails one: it receives the address and the message.",
          "Google finds a jobsite's place on the map from its address when the office saves one: it receives the address the office typed, and nothing about you.",
          "Sentry receives error reports when something in the office or the app fails, so it can be fixed. A report describes the failure and the version of the software. It is built to carry no name, phone number, position or entry. When a report comes from the app, Sentry sees the internet address it arrives from, as any service does, and keeps the city that address suggests, not the address.",
          "The app itself reaches your phone through Apple's or Google's store, under their own terms.",
        ],
      },
      {
        id: "not-done",
        heading: "What TRADER does not do",
        paragraphs: [
          "No advertising. No analytics or tracking of how you use the app. Nothing is sold or shared for marketing. TRADER takes no payments and holds no card or bank details: a payment on an invoice is a note the office writes.",
        ],
      },
      {
        id: "kept",
        heading: "How long it is kept, and your choices",
        paragraphs: [
          "Records are kept for as long as your company uses TRADER, because hours and invoices are business records your company must be able to show. When someone leaves, the office deactivates them: they can no longer sign in, and the hours already recorded stay.",
          "To see what is recorded about you, to have a mistake corrected, or to ask for something to be removed, ask your office first: the records are theirs to change. You can also write to the operator at the address below.",
        ],
      },
    ],
  },
  es: {
    title: "Política de privacidad",
    intro:
      "TRADER es una herramienta de trabajo: el equipo de un contratista de pintura ve su semana y marca entrada y salida en un teléfono, y la oficina del contratista organiza al equipo, lee las horas y factura a sus clientes. Esta página dice qué anota TRADER sobre ti, para qué, y quién más lo maneja. No anota nada más.",
    sections: [
      {
        id: "records",
        heading: "De quién son estos registros",
        paragraphs: [
          "Tu empresa, el contratista que te invitó, decide quién está en TRADER y qué se anota para su negocio. Los registros son de tu empresa. Quien opera TRADER los guarda por cuenta de tu empresa y no los usa para nada más.",
          "Nadie de una empresa puede ver nada de otra empresa.",
        ],
      },
      {
        id: "recorded",
        heading: "Qué se anota",
        paragraphs: [
          "Sobre ti, de parte de tu oficina: tu nombre, el número de celular o el correo con el que inicias sesión, el que la oficina haya dado, y si eres trabajador o administrador. Tú puedes agregar un teléfono de contacto.",
          "Tu horario: los turnos que la oficina planea para ti.",
          "Tus horas: cada vez que marcas entrada, marcas salida, cambias de obra, empiezas un descanso o lo terminas, la aplicación anota que pasó, en qué obra, la hora de tu teléfono y la hora en que el sistema de la oficina lo recibió, y si el teléfono tenía conexión. Estos registros nunca se editan ni se borran. Si uno está mal, la oficina agrega al lado un registro que lo corrige, y los dos se conservan.",
          "Para el trabajo de la oficina: los nombres y datos de contacto de sus clientes, sus obras y sus direcciones, sus facturas y los pagos que anota en ellas.",
        ],
      },
      {
        id: "location",
        heading: "Ubicación",
        paragraphs: [
          "En el momento en que tocas para marcar entrada, marcar salida, cambiar de obra, o empezar o terminar un descanso, la aplicación anota dónde está el teléfono: una sola posición, con qué tan exacta es. La aplicación no te sigue entre un toque y otro, y nada sobre dónde estás se envía a ningún lado si no es con un registro que tú haces.",
          "El reloj por notificación está apagado hasta que tu oficina lo activa para ti y tú lo permites en tu teléfono, y necesita el inicio de sesión con Face ID o huella. Con él activado, tu propio teléfono vigila las obras de tus turnos de hoy y de mañana, también con la aplicación cerrada. Cuando llegas a una dentro del horario de tu turno, o te vas de ella con el reloj corriendo, el teléfono te muestra una notificación. Llegar e irte no se registran ni se envían a tu oficina ni a nadie: nada sale del teléfono hasta que tocas la notificación y confirmas con Face ID o tu huella, y entonces es un registro con su única posición, como cualquier otro toque. Tu oficina puede apagarlo, y tú puedes detenerlo en los ajustes del teléfono cuando quieras; el reloj funciona sin él.",
          "La posición se guarda con el registro para que la oficina sepa si marcaste en la obra. La oficina ve una señal en un registro que no tuvo ubicación o que fue lejos de la obra; no se le muestra un mapa de dónde estuviste.",
          "Tu oficina puede desactivar la ubicación para toda la empresa o solo para ti, y entonces la aplicación ni pide la ubicación ni la anota, y el reloj por notificación queda apagado. También puedes negar el permiso de ubicación del teléfono: el reloj sigue funcionando, y tus registros quedan señalados como sin ubicación.",
          "Un administrador también puede fijar la ubicación de una obra desde donde está su propio teléfono. Esa posición se guarda como el lugar de la obra, no como un registro sobre el administrador.",
        ],
      },
      {
        id: "reminders",
        heading: "Recordatorios",
        paragraphs: [
          "Si activas los recordatorios, tu teléfono te avisa cuando un turno empieza y cuando termina y, con el reloj por notificación activado, cuando llegas a la obra o te vas. El teléfono los programa por sí mismo a partir de tu horario. No se envían desde un servidor y nunca salen del teléfono.",
        ],
      },
      {
        id: "services",
        heading: "Quién más lo maneja",
        paragraphs: [
          "TRADER funciona con servicios de otras empresas, cada una con una sola tarea y recibiendo solo lo que esa tarea necesita:",
          "Clerk te inicia la sesión: recibe tu número de celular o tu correo y envía el código que escribes.",
          "La aplicación y la oficina guardan, en tu propio dispositivo, el número de celular o el correo con el que iniciaste sesión la última vez, para ofrecértelo la próxima. Desde ahí no se envía a ningún lado, y elegir otro número o correo lo borra.",
          "Si activas el inicio de sesión con Face ID o huella en la aplicación, o agregas una llave de acceso en la oficina, tu cara o tu huella nunca sale de tu dispositivo: Clerk recibe solo una clave pública creada por tu dispositivo, que le permite reconocerlo. Una llave de acceso puede guardarse en el administrador de contraseñas de tu dispositivo, bajo los términos de su fabricante.",
          "Si eliges iniciar sesión con Google o con Apple, esa empresa confirma tu correo a Clerk, y se entera de que iniciaste sesión en TRADER, bajo sus propios términos.",
          "Vercel ejecuta el sitio de la oficina y el sistema con el que habla la aplicación, y Neon tiene la base de datos donde se guardan los registros.",
          "Resend entrega una factura por correo cuando la oficina la envía, y una invitación cuando la oficina la manda por correo: recibe la dirección y el mensaje.",
          "Google ubica una obra en el mapa a partir de su dirección cuando la oficina la guarda: recibe la dirección que la oficina escribió, y nada sobre ti.",
          "Sentry recibe informes de error cuando algo falla en la oficina o en la aplicación, para poder arreglarlo. Un informe describe la falla y la versión del programa. Está hecho para no llevar ningún nombre, número de teléfono, posición ni registro. Cuando un informe viene de la aplicación, Sentry ve la dirección de internet de la que llega, como cualquier servicio, y guarda la ciudad que esa dirección sugiere, no la dirección.",
          "La aplicación llega a tu teléfono por la tienda de Apple o de Google, bajo sus propios términos.",
        ],
      },
      {
        id: "not-done",
        heading: "Lo que TRADER no hace",
        paragraphs: [
          "Sin publicidad. Sin analítica ni seguimiento de cómo usas la aplicación. Nada se vende ni se comparte para mercadeo. TRADER no cobra pagos ni guarda datos de tarjetas o de bancos: un pago en una factura es una nota que escribe la oficina.",
        ],
      },
      {
        id: "kept",
        heading: "Cuánto tiempo se guarda, y tus opciones",
        paragraphs: [
          "Los registros se guardan mientras tu empresa use TRADER, porque las horas y las facturas son registros del negocio que tu empresa debe poder mostrar. Cuando alguien se va, la oficina lo desactiva: ya no puede iniciar sesión, y las horas ya registradas se conservan.",
          "Para ver qué hay anotado sobre ti, para que se corrija un error, o para pedir que se quite algo, pregunta primero en tu oficina: los registros son suyos y ellos los cambian. También puedes escribir a quien opera TRADER, a la dirección de abajo.",
        ],
      },
    ],
  },
};

export const TERMS: Record<Language, Document> = {
  en: {
    title: "Terms of use",
    intro:
      "These are the terms for using TRADER, the app and the office website. They are short on purpose. Using TRADER means you accept them.",
    sections: [
      {
        id: "who",
        heading: "Who may use it",
        paragraphs: [
          "TRADER is for a contractor's office and crew. You use it because your company invited you, with the mobile number or email it gave. Sign in only as yourself, and do not let someone else clock in or out for you.",
        ],
      },
      {
        id: "purpose",
        heading: "What it is for",
        paragraphs: [
          "The crew sees its schedule and records its hours. The office plans shifts, reads and corrects hours, and writes and sends invoices. Use it for that work and nothing else.",
        ],
      },
      {
        id: "hours",
        heading: "Hours are a record, not a paycheck",
        paragraphs: [
          "TRADER records when you clocked in and out and adds up the time. It does not run payroll, calculate pay or pay anyone. What you are owed is between you and your company. If your hours look wrong, tell your office: they can add a correcting entry, and the original stays on record.",
        ],
      },
      {
        id: "invoices",
        heading: "Invoices and payments",
        paragraphs: [
          "An invoice in TRADER is written by the company that issues it, and that company is responsible for what it says. TRADER takes no payments and moves no money: a payment shown on an invoice is a note the office wrote.",
        ],
      },
      {
        id: "belongs",
        heading: "The records belong to the company",
        paragraphs: [
          "Everything a company and its crew enter belongs to that company. The privacy policy says what is recorded and who handles it.",
        ],
      },
      {
        id: "notification",
        heading: "The clock by notification",
        paragraphs: [
          "A notification that offers to clock you in or out is only an offer. The entry is your own confirmed tap, at the time you tap, and it is yours like any other. Nothing requires you to allow it on your phone, and the clock in the app is always there.",
        ],
      },
      {
        id: "wrong",
        heading: "When things go wrong",
        paragraphs: [
          "The app keeps working without a signal and sends your entries when it has one. Even so, a phone can be lost, a battery can die, and the service can be unavailable for a time. If something you recorded does not appear, tell your office, who can add the hours.",
        ],
      },
      {
        id: "changes",
        heading: "Changes",
        paragraphs: [
          "If these terms change, the date at the top of this page changes with them.",
        ],
      },
    ],
  },
  es: {
    title: "Términos de uso",
    intro:
      "Estos son los términos para usar TRADER, la aplicación y el sitio de la oficina. Son cortos a propósito. Usar TRADER significa que los aceptas.",
    sections: [
      {
        id: "who",
        heading: "Quién puede usarlo",
        paragraphs: [
          "TRADER es para la oficina y el equipo de un contratista. Lo usas porque tu empresa te invitó, con el número de celular o el correo que ella dio. Inicia sesión solo como tú, y no dejes que otra persona marque entrada o salida por ti.",
        ],
      },
      {
        id: "purpose",
        heading: "Para qué es",
        paragraphs: [
          "El equipo ve su horario y registra sus horas. La oficina planea turnos, lee y corrige horas, y escribe y envía facturas. Úsalo para ese trabajo y para nada más.",
        ],
      },
      {
        id: "hours",
        heading: "Las horas son un registro, no un pago",
        paragraphs: [
          "TRADER anota cuándo marcaste entrada y salida y suma el tiempo. No hace nómina, no calcula sueldos ni le paga a nadie. Lo que se te debe es entre tú y tu empresa. Si tus horas se ven mal, avisa en tu oficina: pueden agregar un registro que las corrija, y el original se conserva.",
        ],
      },
      {
        id: "invoices",
        heading: "Facturas y pagos",
        paragraphs: [
          "Una factura en TRADER la escribe la empresa que la emite, y esa empresa responde por lo que dice. TRADER no cobra pagos ni mueve dinero: un pago que aparece en una factura es una nota que escribió la oficina.",
        ],
      },
      {
        id: "belongs",
        heading: "Los registros son de la empresa",
        paragraphs: [
          "Todo lo que una empresa y su equipo anotan es de esa empresa. La política de privacidad dice qué se anota y quién lo maneja.",
        ],
      },
      {
        id: "notification",
        heading: "El reloj por notificación",
        paragraphs: [
          "Una notificación que te ofrece marcar entrada o salida es solo una oferta. El registro es tu propio toque confirmado, a la hora en que tocas, y es tuyo como cualquier otro. Nada te obliga a permitirla en tu teléfono, y el reloj de la aplicación siempre está ahí.",
        ],
      },
      {
        id: "wrong",
        heading: "Cuando algo falla",
        paragraphs: [
          "La aplicación sigue funcionando sin señal y envía tus registros cuando la tiene. Aun así, un teléfono se puede perder, una batería se puede acabar, y el servicio puede no estar disponible por un rato. Si algo que registraste no aparece, avisa en tu oficina, que puede agregar las horas.",
        ],
      },
      {
        id: "changes",
        heading: "Cambios",
        paragraphs: [
          "Si estos términos cambian, la fecha al principio de esta página cambia con ellos.",
        ],
      },
    ],
  },
};
