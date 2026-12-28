// The office's Spanish catalog, held to the English one's keys by the compiler. The
// trade's words are the phone's (apps/mobile/src/i18n/es.ts): a shift is a "turno", a
// job an "obra", a clock-in "entrada", a break "descanso", People "Personal".
// What a customer receives (the invoice, its PDF, its email) is not here: it is English.
import {
  EARLY_MINUTES,
  LONG_STRETCH_HOURS,
  MAX_JOBSITE_RADIUS_M,
  MIN_JOBSITE_RADIUS_M,
} from "@trader/api/contract";

import type { Catalog } from "./en";

// "a la 1:15", "a las 2:30": the article follows the hour. And a sentence that ends with a time
// whose "a. m." or "p. m." already ends in a period takes no second one.
const las = (time: string) => (/^1:/.test(time) ? "la" : "las");
const end = (text: string) => (text.endsWith(".") ? text : `${text}.`);

export const es: Catalog = {
  devSignIn: "Inicio de sesión de desarrollo",
  devSignInBadEmail: "Escribe un correo electrónico.",
  email: "Correo electrónico",
  signIn: "Iniciar sesión",
  signOut: "Cerrar sesión",
  teamSignIn: "Acceso del equipo",
  getApp: "Obtén la aplicación",
  whatsAppChat: "Escríbenos por WhatsApp",
  emailUs: (address) => `Escribir a ${address}`,
  photos: "Nuestro trabajo",
  home: {
    contact: "Contacto",
    emailShort: "Correo",
    beforeAfter: "Antes y después",
    before: "Antes",
    after: "Después",
    seeFinished: "Míralo terminado",
    seeBefore: "Míralo antes",
    whatWeDo: "Lo que hacemos",
    services: "Servicios",
    projects: "Proyectos",
    team: "Para el equipo",
    elsewhere: "Más de nuestro trabajo",
    viewPhoto: (what) => `Ver más grande: ${what}`,
    viewer: "Fotos de nuestro trabajo",
    previous: "Foto anterior",
    next: "Foto siguiente",
    photoOf: (n, total) => `${n} de ${total}`,
  },
  get: {
    title: "Obtén la aplicación TRADER",
    explain:
      "La aplicación a la que te invitó la oficina: tu semana, y marcar entrada y salida.",
    iphone: "Obtenla para iPhone",
    android: "Obtenla para Android",
    linkMissing: "El enlace todavía no está aquí.",
    askOffice: "Pídeselo a la oficina.",
    askOnWhatsApp: "Pídeselo a la oficina por WhatsApp",
    otherAndroid: "¿Estás en un teléfono Android?",
    otherIphone: "¿Estás en un iPhone?",
    androidNote:
      "En Android la oficina primero tiene que agregar tu cuenta de Google a la lista de pruebas. Si la página dice que la aplicación no está disponible, pídeles que te agreguen.",
    thenSignIn:
      "Después abre la aplicación e inicia sesión con el número de celular o el correo electrónico con el que la oficina te invitó.",
    home: "Volver a la página principal",
  },
  account: "Tu cuenta",
  command: {
    title: "Buscar o hacer",
    open: "Buscar",
    placeholder: "Una persona, una obra, un cliente, una factura, o qué hacer",
    placeholderShort: "Persona, obra, cliente…",
    placeholderWorker: "Página: Hoy, Semana, Yo",
    whatYouCanDo: "Qué puedes hacer",
    results: "Lo que se encontró",
    hint: "Arriba y abajo para elegir, Enter para ir, Esc para cerrar.",
    hintTouch: "Elige uno para ir.",
    hintNone: "Esc para cerrar.",
    none: "Nada con ese nombre.",
    unread: "La búsqueda no cargó. Revisa la conexión e inténtalo de nuevo.",
    inactive: "Desactivada",
    kinds: {
      person: "Persona",
      job: "Obra",
      customer: "Cliente",
      invoice: "Factura",
    },
    actions: {
      shift: "Turno nuevo",
      job: "Obra nueva",
      customer: "Cliente nuevo",
      invoice: "Factura nueva",
      invite: "Invitar a una persona",
      export: "Exportar horas",
    },
  },
  keys: {
    title: "Teclado",
    open: "Atajos de teclado",
    explain:
      "En cualquier tabla y en el horario. Una tecla no hace nada mientras escribes en un campo. Todo esto también se puede hacer con el puntero o con Tab.",
    space: "Espacio",
    does: {
      next: "Fila siguiente. Desde la página, J o K va a la primera fila de la tabla; en el horario pasan primero por los turnos de una celda.",
      previous: "Fila anterior.",
      along:
        "A lo largo de la fila: la siguiente celda de la semana en Horas y en el horario.",
      open: "Abrir el panel o la página de la fila.",
      close: "Cerrar el panel. El foco vuelve a donde estaba.",
      tab: "El siguiente control, como en todas partes.",
      menu: "Buscar o hacer, desde cualquier pantalla.",
      undo: "Deshacer lo que acabas de hacer, mientras se muestra su nota.",
      help: "Esta lista.",
    },
  },
  jobsTabs: "Obras y clientes",
  loadingRows: "Cargando",
  language: "Idioma",
  languages: { en: "English", es: "Español" },

  navigation: "Oficina",
  menu: "Menú",
  skipToContent: "Saltar al contenido",
  nav: {
    today: "Hoy",
    people: "Personal",
    customers: "Clientes",
    jobs: "Obras",
    schedule: "Horario",
    hours: "Horas",
    invoices: "Facturas",
    week: "Semana",
    me: "Yo",
  },
  worker: {
    workedToday: "Trabajadas hoy",
    off: "No estás trabajando.",
    since: (time, day) =>
      day === null
        ? `Desde ${las(time)} ${time}`
        : `Desde el ${day}, a ${las(time)} ${time}`,
    onClockSince: (time, day) =>
      day === null
        ? `Trabajando desde ${las(time)} ${time}`
        : `Trabajando desde el ${day}, a ${las(time)} ${time}`,
    onTheClock: "Trabajando",
    onBreak: "En descanso",
    earlier: (job, day) =>
      `Sigues trabajando en ${job} desde el ${day}. Marca salida en el teléfono.`,
    shiftHours: (span) => `Tu turno: ${span}`,
    noShift: "No tienes turno hoy.",
    noMoreShifts: "No tienes más turnos hoy.",
    nextShift: (job, start) =>
      end(`Tu próximo turno es en ${job} a ${las(start)} ${start}`),
    message: "Escribir a la oficina",
    messageOffice: "Escribir a la oficina por WhatsApp",
    address: "Dirección",
    noAddress: "La oficina no ha puesto una dirección.",
    notes: "Notas de la oficina",
    noNotes: "No hay notas para esta obra.",
    onPhone: "Marcas entrada y salida en la aplicación TRADER de tu teléfono.",
    weekTitle: "Semana",
    shifts: "Tus turnos, las próximas dos semanas",
    nothingScheduled: "No tienes nada programado. Pregunta a la oficina.",
    today: "Hoy",
    hours: "Tus horas, las últimas dos semanas",
    noHours: "No hay horas que mostrar.",
    stillOpen: "Trabajando",
    dayTotal: (hours) => `${hours} en total`,
    partOfWeek: "Parte de una semana",
    flags: {
      offline: "Sin conexión: se guardó en el teléfono y se envió después.",
      corrected: "Corregido: la oficina corrigió esto.",
      user_timed: "Hora puesta a mano: la hora se escribió, no se marcó.",
      location: "Ubicación: sin ubicación, o lejos de la obra.",
      clock_skewed: "Reloj erróneo: el reloj de este teléfono parecía estar mal.",
      unscheduled: "Fuera del horario: la oficina puede revisarlo.",
    },
    howYouSignIn: "Cómo inicias sesión",
    codeSentHere: "Tu código para iniciar sesión se envía aquí.",
    officeChanges: "La oficina cambia tu nombre, tu número y tu correo.",
    officeChangesNoEmail: "La oficina cambia tu nombre y tu número.",
  },
  hoursTitle: "Horas",
  people: "Personal",
  peopleActive: "Activas",
  customers: "Clientes",
  jobs: "Obras",
  schedule: {
    title: "Horario",
    previousWeek: "Semana anterior",
    nextWeek: "Semana siguiente",
    view: "Vista",
    byPerson: "Por persona",
    byJobsite: "Por obra",
    person: "Persona",
    choosePerson: "Elige una persona",
    jobsite: "Obra",
    everyone: "Todo el personal",
    showPerson: "Mostrar",
    day: "Día",
    addShift: "Agregar turno",
    lastFilled: "Están puestas su última obra y sus horas. Cambia lo que sea distinto.",
    addShiftFor: (name, day) => `Agregar un turno para ${name} el ${day}`,
    copyLastWeek: "Copiar la semana pasada",
    noShifts: "No hay turnos esta semana.",
    noCrew:
      "No hay personal activo, así que no hay turnos que mostrar. Agrega a las personas que trabajan contigo.",
    shifts: (n) => (n === 1 ? "1 turno" : `${n} turnos`),
    inWeek: (n) => (n === 1 ? "1 turno esta semana" : `${n} turnos esta semana`),
    noShiftThisDay: "Sin turno este día",
    people: (n) => (n === 1 ? "1 persona" : `${n} personas`),
    locked: "Empezado",
    lockedExplain:
      "Alguien marcó entrada en este turno, así que su obra, su día y su inicio quedan fijos. Puede terminar antes, y la persona puede pasar a otra obra.",
    personWeek: (name) => `La semana de ${name}`,
    personWeekEmpty: "Todavía no hay turnos esta semana.",
    endEarly: "Terminar antes",
    endEarlyAt: "Hora en que termina",
    endEarlyEffect: (name, jobsite, was, at) =>
      `${end(`El turno de ${name} en ${jobsite} terminará a ${las(at)} ${at} y no a ${las(was)} ${was}`)} Las horas registradas no cambian: marca salida en su propio teléfono.`,
    endedEarly: "El turno ahora termina antes.",
    notEarlier: "Elige una hora anterior al final que el turno tiene ahora.",
    notAfterStart: "Elige una hora posterior al inicio del turno.",
    move: "Mover a otra obra",
    moveTo: "Mover a",
    moveNow: (time) => `Se mueve a ${las(time)} ${time}, la hora de ahora.`,
    moveEffect: (name, from, to, at, until) =>
      `${end(`Desde ${las(at)} ${at}, ${name} tiene turno en ${to} hasta ${las(until)} ${until}, y el turno en ${from} termina a ${las(at)} ${at}`)} Cambia de obra en su propio teléfono.`,
    moved: "Listo, movido. Cambia de obra en su propio teléfono.",
    moveNotNow: "Mover es para un turno que está en curso hoy.",
    sameJob: "Ya está en esa obra.",
    correctInLabor: "Corregir en Horas",
    shift: "Turno",
    openJob: "Abrir la página de la obra",
    jobNowhere: "Esta obra aún no tiene ubicación.",
    days: "Días",
    start: "Empieza",
    end: "Termina",
    save: "Guardar turno",
    add: "Agregar turno",
    addShifts: (n) => (n === 1 ? "Agregar 1 turno" : `Agregar ${n} turnos`),
    remove: "Quitar turno",
    saving: "Guardando…",
    did: {
      moved: (name, day) => `El turno de ${name} se movió al ${day}.`,
      changed: (name, hours) => end(`El turno de ${name} cambió a ${hours}`),
      removed: (name, day) => `Se quitó el turno de ${name} del ${day}.`,
    },
    undo: "Deshacer",
    undoneChange: "Deshecho: el turno quedó como estaba.",
    undoneAdd: "Deshecho: no se agregó nada.",
    notDone: (why) => `No se guardó nada. ${why}`,
    unknownOutcome:
      "No pudimos saber si eso se hizo. Revisa la semana; intentarlo de nuevo es seguro.",
    openAgain: "Abrirlo de nuevo",
    notUndone: (why) => `No se pudo deshacer. ${why}`,
    added: (n) => (n === 1 ? "1 turno agregado." : `${n} turnos agregados.`),
    alreadyThere: (n) => (n === 1 ? " 1 ya estaba." : ` ${n} ya estaban.`),
    notAdded: (day) => `${day}: no se agregó.`,
    pickDay: "Elige al menos un día.",
    endAfterStart: "El final debe ser después del inicio.",
    overlap: (other, hours) => end(`Se cruza con ${other} durante ${hours}`),
    thisShift: "Este turno",
    anotherShift: "otro turno",
    overlapRefused:
      "Una persona está en una sola obra a la vez. Cambia las horas o el día.",
    overlapsHeading: "Cruces",
    issue: {
      duplicate: "Ese turno ya existe.",
      overlap: (a, b, hours) => end(`${a} y ${b} se cruzan durante ${hours}`),
      changed: "El horario cambió mientras tanto. Cierra esto e inténtalo de nuevo.",
    },
    refused: {
      started: (shift) =>
        `Alguien ya marcó entrada en ${shift}, y esto cambiaría lo que lo permitió.`,
      locked:
        "Alguien marcó entrada en este turno, así que no puede cambiar. Corrige sus horas en Horas.",
      stale: "Este turno cambió mientras tanto. Cierra esto e inténtalo de nuevo.",
      changed: "Este turno cambió en otra pantalla.",
      gone: "Este turno se quitó en otra pantalla.",
      userInactive: "Esa persona está desactivada.",
      userAdmin: "Esa persona es administrador, y un administrador no tiene turnos.",
      jobArchived: "Esa obra está archivada.",
    },
    copyTitle: "Copiar la semana pasada",
    copyExplain: (from, to) =>
      `Copia los turnos de la semana del ${from} a la semana del ${to}.`,
    copyCreate: (n) => (n === 1 ? "Crear 1 turno" : `Crear ${n} turnos`),
    copyNothing: "No hay nada que crear.",
    copyNoSource: "Esa semana no tiene turnos, así que no hay nada que copiar.",
    copyLeftOut: (n) => (n === 1 ? "1 turno queda fuera" : `${n} turnos quedan fuera`),
    copyWillCreate: (n) => (n === 1 ? "Se creará 1 turno" : `Se crearán ${n} turnos`),
    copyDone: (n) => (n === 1 ? "Se creó 1 turno." : `Se crearon ${n} turnos.`),
    copyStale:
      "El horario cambió desde que se mostró esto. Esta es la copia como quedaría ahora.",
    copyFailed:
      "No pudimos saber si eso se hizo. Puedes intentar la misma copia de nuevo: nada se copia dos veces.",
    undoCopy: (n) =>
      n === 1 ? "Deshacer la copia de 1 turno" : `Deshacer la copia de ${n} turnos`,
    undoEffect: (n) =>
      `${n === 1 ? "El turno" : `Los ${n} turnos`} que creó esta copia se ${n === 1 ? "quitará" : "quitarán"}, aunque ${n === 1 ? "haya cambiado" : "hayan cambiado"} después.`,
    undoLocked: (n) =>
      `Una copia de ${n === 1 ? "1 turno" : `${n} turnos`} no se puede deshacer: alguien marcó entrada en ${n === 1 ? "él" : "uno de ellos"}.`,
    undone: (n) => (n === 1 ? "Se quitó 1 turno." : `Se quitaron ${n} turnos.`),
    leftOut: {
      user_inactive: "persona desactivada",
      user_admin: "ahora es administrador, sin turnos",
      job_archived: "obra archivada",
      duplicate: "ya estaba",
      overlap: "se cruzaría",
      started: "alguien ya marcó entrada ese día",
    },
  },
  crewStatus: { break: "En descanso", late: "Tarde" },
  todayScreen: {
    title: "Hoy",
    attention: "Requiere atención",
    attentionClear: "Nada requiere atención.",
    onSchedule: "En el horario de esta semana",
    setLocation: "Fijar la ubicación",
    setLocationOf: (job) => `Fijar la ubicación de ${job}`,
    openSince: (job, day) => `${job}, desde el ${day}`,
    shiftFrom: (job, start) => `${job}, turno desde ${las(start)} ${start}`,
    correct: "Corregir",
    correctOf: (name) => `Corregir en Horas el tiempo de ${name}`,
    whatsApp: "WhatsApp",
    whatsAppOf: (name) => `Escribir a ${name} por WhatsApp`,
    noNumber: "Sin número",
    more: (n) => (n === 1 ? "Y 1 más" : `Y ${n} más`),
    onTheClock: "Trabajando ahora",
    whoAndWhere: "Quién y dónde",
    unbegun:
      "Todavía no hay personal ni obras. Agrega a las personas que trabajan contigo y después una obra para ellas.",
    addPeople: "Agregar personas",
    addJob: "Agregar una obra",
    seeSchedule: "Ver el horario",
    time: "Hora",
    since: (time) => `desde ${las(time)} ${time}`,
    sinceDay: (day, time) => `desde el ${day},\n${time}`,
    expected: "Por llegar",
    done: "Terminaron por hoy",
    worked: (hours) => `${hours} trabajadas`,
    money: "Dinero",
    owed: "Por cobrar",
    overdue: "Vencido",
    drafts: "Borradores por emitir",
    notInvoiced: "Terminadas, sin factura",
    jobsCount: (n) => (n === 1 ? "1 obra" : `${n} obras`),
    asOf: (time) => `A ${las(time)} ${time}`,
  },
  legal: {
    onThisPage: "En esta página",
    privacy: "Política de privacidad",
    terms: "Términos de uso",
    lastChanged: (day) => `Último cambio: ${day}`,
    draft:
      "Borrador. Este texto todavía no está aprobado y puede cambiar antes de que TRADER se publique.",
    operator: "Quién opera TRADER",
    operatorToCome:
      "Falta agregar a este borrador el nombre legal de quien opera TRADER.",
    contactToCome:
      "Falta agregar a este borrador una dirección para preguntas sobre privacidad.",
  },
  settings: {
    title: "Ajustes",
    languageApplies:
      "Cambia al momento, solo en este navegador. No hay nada que guardar.",
    company: "Empresa",
    companyExplain: "Estos datos se imprimen en todas las facturas.",
    companyName: "Nombre de la empresa",
    companyEmail: "Correo electrónico",
    howToPay: "Cómo pagar",
    howToPayHint:
      "Unas pocas líneas, impresas tal como las escribas bajo “How to pay” en todas las facturas.",
    terms: "Plazo de pago, en días",
    termsHint:
      "Días desde que se emite una factura hasta que vence. 0 es pago al recibirla.",
    missing: (address, phone, email) =>
      `Falta ${new Intl.ListFormat("es", { type: "conjunction" }).format([
        ...(address ? ["la dirección"] : []),
        ...(phone ? ["el teléfono"] : []),
        ...(email ? ["el correo"] : []),
      ])}.`,
    missingPay: "Todavía no hay nada en «Cómo pagar».",
    badTerms: "Escribe un número entero de días, de 0 a 365.",
    badPhone: "Escribe un número que WhatsApp pueda abrir, con su código de país.",
    timezone: "Zona horaria",
    timezoneHint:
      "Se muestra, no se cambia aquí: las horas ya registradas se ponen en sus días según ella. Pide al soporte de TRADER que la cambie: support@jpteq.app",
    saveCompany: "Guardar empresa",
    clock: "Reloj de horas",
    enforcement: "Exigir el horario",
    enforcementIs: {
      on: `Activado: una persona marca entrada solo en un turno suyo, desde ${EARLY_MINUTES} minutos antes de que empiece.`,
      off: "Desactivado: una persona marca entrada en cualquier obra abierta, a cualquier hora.",
    },
    enforcementTurnOn: "Exigir el horario",
    enforcementTurnOff: "Dejar de exigir el horario",
    enforcementEffect: {
      on: "Desde la próxima vez que cada teléfono sincronice, una persona podrá marcar entrada solo en un turno suyo. Quien no tenga turno hoy no podrá marcar entrada hasta que la oficina le agregue uno.",
      off: "Desde la próxima vez que cada teléfono sincronice, cualquiera podrá marcar entrada en cualquier obra abierta a cualquier hora, con turno o sin él.",
    },
    stamps: "Ubicación al marcar",
    stampsIs: {
      on: "Activado: cada vez que alguien marca se anota dónde está el teléfono, y marcar lejos de la obra deja un aviso.",
      off: "Desactivado: al marcar no se anota ninguna ubicación, y no queda ningún aviso por ella.",
    },
    stampsTurnOn: "Activar la ubicación al marcar",
    stampsTurnOff: "Desactivar la ubicación al marcar",
    stampsEffect: {
      on: "Desde la próxima vez que cada teléfono sincronice, pedirá la ubicación del teléfono y la anotará cada vez que alguien marque. Quienes tengan Desactivado en su propia fila siguen sin ella.",
      off: "Desde la próxima vez que cada teléfono sincronice, al marcar no se anotará ninguna ubicación. Quienes tengan Activado en su propia fila la siguen teniendo.",
    },
    me: "Yo",
  },
  invoices: {
    title: "Facturas",
    explain:
      "Un borrador es tuyo para cambiarlo. Al emitirlo recibe el siguiente número y queda fijo; después lo único que se puede hacer es anularlo.",
    newDraft: "Nueva factura",
    newDraftExplain: "Empieza un borrador. No se envía nada.",
    job: "Obra",
    chooseJob: "Elige una obra",
    start: "Empezar borrador",
    none: "Todavía no hay facturas.",
    number: "Número",
    customer: "Cliente",
    total: "Total",
    comesTo: "total",
    owing: "saldo",
    status: {
      draft: "Borrador",
      issued: "Emitida",
      partly_paid: "Pagada en parte",
      paid: "Pagada",
      overdue: "Vencida",
      void: "Anulada",
    },
    statusHeader: "Estado",
    notSent: "Sin enviar",
    issuedOn: "Emitida",
    due: "Vence",
    dueOn: (day) => `Vence el ${day}`,
    balance: "Saldo",
    presets: {
      all: "Todas",
      drafts: "Borradores",
      outstanding: "Por cobrar",
      overdue: "Vencidas",
      paid: "Pagadas",
    },
    noneHere: "No hay facturas que mostrar.",
    truncated: (shown: number) =>
      `Se muestran las ${shown} más recientes. Las anteriores están en la página de cada obra.`,
    figures: { overdue: "Vencido", paidThisMonth: "Cobrado este mes" },
    draftOf: (job) => `Borrador — ${job}`,
    invoiceNo: (n) => `Factura ${n}`,
    gone: "No hay ninguna factura en esta dirección",
    page: {
      from: "De",
      billTo: "Facturar a",
      draft: "Factura",
      noNumber: "Recibe su número al emitirla",
      issued: (day) => `Emitida el ${day}`,
      dueEmpty: "Vacía: según el plazo de pago",
      addThem: "Ponerlos",
    },
    sent: "Enviada",
    next: { send: "Lo siguiente: enviarla", record: "Lo siguiente: anotar un pago" },
    by: (who, when) => `${who}, ${when}`,
    // A time ends in the point of its "a. m.", which ends the sentence too.
    voidedBy: (who, when) =>
      `Anulada por ${who}, ${when}. Conserva su número y sus líneas, y no se puede emitir de nuevo.`.replace(
        "..",
        ".",
      ),
    lines: "Líneas",
    description: "Descripción",
    quantity: "Cantidad",
    unit: "Unidad",
    price: "Precio por unidad",
    amount: "Importe",
    addLine: "Agregar una línea",
    removeLine: (n) => `Quitar la línea ${n}`,
    lineOf: (n, label) => `Línea ${n}: ${label}`,
    noLines: "Todavía no hay líneas. Agrega una, o copia las horas de un día.",
    tax: "Impuesto",
    subtotal: "Subtotal",
    save: "Guardar borrador",
    saved: "Borrador guardado.",
    unsaved: "Guarda el borrador antes de emitirlo.",
    notSaved: "Aún sin guardar.",
    leaveUnsaved: "Este borrador tiene cambios sin guardar. ¿Salir sin guardarlos?",
    noLinesToIssue: "Este borrador no se puede emitir hasta que tenga una línea.",
    badQuantity: "Escribe una cantidad mayor que cero.",
    badPrice: "Escribe un precio.",
    badTax: "Escribe el impuesto como un importe, o 0.",
    tooLarge: "Un importe de esta factura es demasiado grande para guardarlo.",
    draw: "Las horas de esta obra",
    drawExplain:
      "Copiar un día agrega una línea con esas horas como cantidad. El precio lo escribes tú.",
    recordedOn: (hours, days, when) =>
      `${hours}\u00a0h registradas en ${days === 1 ? "1 día" : `${days} días`}, ${when}`,
    showDays: (n) => (n === null ? "Ver todos los días" : `Ver los ${n} días`),
    hoursOf: (quantity) => `${quantity}\u00a0h`,
    onThisDraft: "En este borrador",
    onOtherDrafts: (n) => (n === 1 ? "En otro borrador" : `En otros ${n} borradores`),
    onInvoice: (n, hours) =>
      hours === null ? `En la factura ${n}` : `En la factura ${n}: ${hours}\u00a0h`,
    stillOnTheClock: (n) =>
      n === 1
        ? "1 persona sigue trabajando. Ese tiempo no está en estas horas."
        : `${n} personas siguen trabajando. Ese tiempo no está en estas horas.`,
    add: "Copiar horas",
    nothingToDraw: "Esta obra todavía no tiene horas.",
    issue: "Emitir factura",
    issueEffect: (total) =>
      `Esta factura por ${total} recibe el siguiente número y ya no se podrá cambiar. Sus líneas y su impuesto quedan fijos como están guardados ahora.`,
    issued: (n) => `Emitida como factura ${n}.`,
    noSeries:
      "Esta empresa todavía no tiene una serie de números de factura. Se crea cuando se da de alta la empresa.",
    removeDraft: "Borrar borrador",
    removeEffect:
      "Este borrador y sus líneas se borrarán. No tiene número, así que no se pierde ninguno.",
    removed: "Borrador borrado.",
    voidIt: "Anular factura",
    pdf: "Descargar PDF",
    sendHeading: "Enviar por correo al cliente",
    sendExplain:
      "Envía esta factura como PDF. Cada envío queda anotado aquí, haya salido o no.",
    sendTo: "Enviar a",
    sendingTo: (to) => `A ${to}`,
    send: "Enviar factura",
    sendSent: "Enviada.",
    sendFailed: "No se pudo completar. Puedes enviarla de nuevo.",
    noSends: "Todavía no se ha enviado.",
    neverSent: "Nunca se envió.",
    sentTo: (to, by, at) => `Enviada a ${to} por ${by}, ${at}`,
    failedTo: (to, by, at) => `No se envió a ${to} (lo intentó ${by}, ${at})`,
    sendFailures: {
      mail_not_configured:
        "El correo todavía no está configurado para esta oficina. No se envió nada.",
      recipient_not_allowed:
        "Este sistema no puede enviar a esa dirección. No se envió nada.",
      provider_refused:
        "El servicio de correo rechazó el mensaje. Revisa la dirección y envíala de nuevo.",
      provider_unreachable:
        "No se pudo llegar al servicio de correo. Envíala de nuevo en un momento.",
    },
    pdfSaved: (filename) => `Se guardó ${filename}.`,
    voidEffect: (n) =>
      `La factura ${n} quedará anulada. Conserva su número y sus líneas, y no se puede emitir de nuevo.`,
    voided: "Factura anulada.",
    unknownOutcome:
      "No pudimos saber si eso se hizo. La factura se volvió a leer: revísala; intentarlo de nuevo es seguro.",
    changedMeanwhile:
      "Este borrador cambió en otra pantalla y no se emitió. Revísalo otra vez y emítelo.",
    changedNotSaved: "Este borrador cambió en otra pantalla y no se guardó.",
    loadSaved: "Cargar el borrador guardado",
    loadSavedEffect: "Los cambios que no has guardado aquí se perderán.",
    firstTryStands:
      "El primer intento ya había llegado y aparece aquí. Lo que cambiaste después no se tomó en cuenta.",
    reversed: "Pago revertido.",
    notReversed: {
      void: "Esta factura está anulada, así que sus pagos quedan como están.",
      already_reversed: "Ese pago ya está revertido.",
      is_reversal: "Una reversión no se puede revertir.",
      id_conflict: "No se pudo completar. Inténtalo de nuevo.",
    },
    isIssued: "Esta factura está emitida y ya no se puede cambiar.",
    owed: "Por cobrar",
    paid: "Pagado",
    paidInFull: "Pagada por completo",
    payments: "Pagos",
    noPayments: "Todavía no hay ningún pago anotado.",
    stillOwed: (amount) => `${amount} por cobrar`,
    owedBy: (amount, day) => `${amount}, vence el ${day}`,
    recordedBy: (who) => `Anotado por ${who}`,
    reversedMark: "Revertido",
    reversalMark: "Reversión",
    methods: {
      check: "Cheque",
      cash: "Efectivo",
      card: "Tarjeta",
      bank_transfer: "Transferencia bancaria",
      other: "Otro",
    },
    recordPayment: "Anotar un pago",
    lastMethod: (method: string) =>
      `Su último pago fue con ${method}, así que está elegido.`,
    recordExplain:
      "Una nota del dinero que pagó el cliente. TRADER no cobra ni mueve dinero.",
    paymentAmount: "Importe",
    paymentDay: "Pagado el",
    paymentMethod: "Forma de pago",
    paymentNote: "Nota (opcional)",
    record: "Anotar pago",
    recordOf: (amount) => `Anotar pago de ${amount}`,
    recorded: "Pago anotado.",
    badAmount: "Escribe el importe pagado, mayor que cero.",
    badDay: (today) => `Ese día todavía no ha llegado. Hoy es ${today}.`,
    overpaid: (owed) => `Eso es más que los ${owed} que quedan por cobrar.`,
    reverse: "Revertir",
    reverseOf: (amount) => `Revertir el pago de ${amount}`,
    reverseEffect: (amount) =>
      `El pago de ${amount} quedará marcado como revertido y dejará de contar. Las dos anotaciones se quedan en la factura.`,
    hasPayments:
      "Todavía hay un pago en pie en esta factura. Reviértelo antes de anularla.",
  },

  loading: "Cargando…",
  signInNotAdded: "Ninguna empresa ha agregado este acceso. Pregunta en la oficina.",
  signedOut: {
    title: "Tu sesión se cerró",
    opens: (page) => `Inicia sesión y ${page} se abre otra vez.`,
    opensWeek: (page) => `Inicia sesión y ${page} se abre otra vez, en la misma semana.`,
    opensFilter: (page) =>
      `Inicia sesión y ${page} se abre otra vez, con el mismo filtro.`,
    opensPage: "Inicia sesión y la página donde estabas se abre otra vez.",
    notSaved: "Lo que habías escrito no se guardó.",
  },
  notAdded: {
    title: "Ninguna empresa ha agregado este acceso",
    ask: "Pregunta en la oficina.",
  },
  signInNotSetUp: "El inicio de sesión no está configurado en este servidor.",
  signInForm: {
    google: "Continuar con Google",
    or: "o",
    googleRefused:
      "Ninguna empresa ha agregado esa cuenta de Google. Pregunta en la oficina.",
    signingIn: "Iniciando tu sesión…",
    gettingReady: "Preparando el acceso…",
    notLoaded:
      "No se pudo cargar el inicio de sesión. Revisa tu conexión y vuelve a cargar esta página.",
    backToSignIn: "Volver a iniciar sesión",
    usePasskey: "Usar una llave de acceso",
    passkeyFailed: "Esa llave de acceso no funcionó. Inicia sesión con un código.",
    helper: "Escribe tu número de celular o tu correo. Te enviaremos un código.",
    address: "Número de celular o correo",
    send: "Envíame un código",
    sending: "Enviando…",
    badAddress: "Escribe un número de celular de diez dígitos o un correo.",
    codeTitle: "Escribe el código",
    codeTexted: (number) => `Lo enviamos por mensaje de texto al ${number}.`,
    codeEmailed: (address) => `Lo enviamos por correo a ${address}.`,
    code: "Código",
    codeDigits: (count) => `${count} dígitos`,
    checking: "Revisando…",
    resend: "Enviar otro código",
    codeResent: "Te enviamos un código nuevo.",
    resendIn: (seconds) => `Enviar otro código en ${seconds} s`,
    change: "Usar otro número o correo",
    lastNumber: "La última vez en este dispositivo iniciaste sesión con este número.",
    lastEmail: "La última vez en este dispositivo iniciaste sesión con este correo.",
    sendToNumber: (ending: string) =>
      `Enviar un código al número que termina en ${ending}`,
    sendToEmail: (ending: string) =>
      `Enviar un código al correo que termina en ${ending}`,
    codeWrong: "Ese código no funcionó. Revísalo o pide uno nuevo.",
    codeExpired: "Ese código venció. Pide uno nuevo.",
    tooMany: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
    locked:
      "Este acceso está bloqueado por ahora. Inténtalo más tarde o pregunta en la oficina.",
    failed: "No se pudo completar. Revisa tu conexión e inténtalo de nuevo.",
    unfinished: "El inicio de sesión no pudo terminar aquí. Pregunta en la oficina.",
    trouble: "¿Problemas para iniciar sesión?",
    troubleNoCode:
      "¿No llegó el código? Espera 30 segundos y pide otro. También puedes usar tu correo si la oficina lo tiene.",
    troubleNewDevice:
      "¿Teléfono nuevo, llave de acceso perdida o Face ID no funciona? Inicia sesión con un código. Después actívalo de nuevo.",
    troubleNeverInvited:
      "¿Nunca te invitaron? Solo la oficina puede agregarte. Pregúntales.",
  },
  notPermitted: "No tienes permiso.",
  adminsOnly: "Esta pantalla es para quienes administran la oficina.",
  requestFailed: "Puede que eso no se haya hecho. Intentarlo de nuevo es seguro.",
  noConnection:
    "Sin conexión: esto no se envió. Vuelve a intentarlo cuando haya conexión.",
  fieldRefusal: {
    missing: "Completa este campo.",
    email: "Escribe un correo electrónico.",
    other: "Este campo no acepta ese valor.",
  },
  changedElsewhere: {
    nothingSaved:
      "No se guardó nada. Lo que está marcado arriba cambió en otra pantalla. Revísalo y guarda de nuevo para que quede tu cambio.",
    late: "No se guardó nada: esto cambió en otra pantalla.",
    now: (value) => `En otra pantalla se cambió a: ${value}`,
    cleared: "Se borró en otra pantalla.",
  },
  loadFailed: "Esta página no cargó.",
  refreshFailed: (time: string) =>
    `No se pudo actualizar: esto es lo último leído (${time}).`,
  refreshing: (time) => `A ${las(time)} ${time} · actualizando`,
  loadFailedHelp: "No se cambió nada. Revisa la conexión e inténtalo de nuevo.",
  tryAgain: "Intentar de nuevo",
  pageError: "Algo salió mal en esta página",
  pageErrorHelp: "El paso que falló no guardó nada. Inténtalo de nuevo para seguir.",
  fallback: {
    notFoundCode: "Error 404",
    notFoundTitle: "No encontramos esa página",
    notFoundBody:
      "Puede que la dirección esté mal escrita o que la página se haya movido. No se cambió nada.",
    publicErrorBody:
      "No se cambió nada. Inténtalo de nuevo, o vuelve a la página de inicio.",
    goToToday: "Ir a Hoy",
    goHome: "Ir a la página de inicio",
    goBack: "Volver",
    tryAgain: "Intentar de nuevo",
    reference: "Referencia",
  },
  cancel: "Cancelar",

  details: "Datos",

  emptyPeople: "Todavía no se ha invitado a nadie.",
  addPerson: "Invitar a una persona",
  invite: "Invitar",
  name: "Nombre",
  role: "Rol",
  status: "Estado",
  edit: "Editar",
  unsaved: {
    said: "Lo que cambiaste aquí no está guardado.",
    ask: "¿Descartarlo?",
    keep: "Seguir editando",
    discard: "Descartar",
  },
  close: "Cerrar",
  emailTaken: "Otra persona ya tiene ese correo.",
  phoneTaken: "Otra persona ya tiene ese número de celular.",
  companyClosed: "Esta empresa de demostración no puede invitar a nadie.",
  mobileNumber: "Número de celular",
  addressNeeded: "Escribe un número de celular o un correo.",
  mobileNumberInvalid: "Escribe un número de diez dígitos de Estados Unidos o Canadá.",
  inviteAddressHint: "Da un número de celular, un correo, o ambos.",
  inviteCodeHint: "Inician sesión con un código enviado al que escriban.",
  deactivate: "Desactivar",
  reactivate: "Reactivar",
  lastAdmin: "Es el último administrador. Primero haz administrador a alguien más.",
  deactivatePersonEffect: (name) =>
    `${name} no podrá iniciar sesión ni enviar horas desde su teléfono. Las horas que la oficina ya tiene se conservan. Sus turnos por delante se quedan en el horario, marcados.`,
  unchanged: "Sin cambios.",
  customerActive: "Activo",
  customerDeactivated: "Desactivado",
  invitationStatus: {
    not_sent: "Sin enviar",
    sent: "Enviada · sin verificar",
    verified: "Verificada",
  },
  deactivated: "Desactivada",
  roles: { admin: "Administrador", worker: "Trabajador" },
  passkeys: {
    title: "Llaves de acceso",
    explain:
      "Una llave de acceso te inicia la sesión en la oficina con el bloqueo de este dispositivo, sin código. Tu cara o tu huella nunca sale del dispositivo.",
    offer:
      "Inicia sesión más rápido la próxima vez: agrega una llave de acceso, y el bloqueo de este dispositivo te inicia la sesión sin código.",
    add: "Agregar una llave de acceso",
    notNow: "Ahora no",
    added: "Llave de acceso agregada. La próxima vez, elige Usar una llave de acceso.",
    removed: "Llave de acceso quitada.",
    none: "Todavía no hay llaves de acceso.",
    unnamed: "Llave de acceso",
    addedOn: (day) => `Agregada el ${day}`,
    lastUsed: (day) => `usada por última vez el ${day}`,
    neverUsed: "nunca usada",
    remove: "Quitar",
    removeEffect: (name) =>
      `${name} ya no te iniciará la sesión. Puedes seguir iniciando sesión con un código, y agregar otra llave de acceso.`,
    signInAgain: "Iniciar sesión de nuevo",
    failures: {
      sign_in_again:
        "Primero inicia sesión de nuevo: una llave de acceso se puede agregar o quitar dentro de los diez minutos después de iniciar sesión.",
      cancelled: "No se cambió nada.",
      exists: "Este dispositivo ya tiene una llave de acceso tuya.",
      unsupported: "Este navegador no puede usar llaves de acceso.",
      failed: "No se pudo completar. Inténtalo de nuevo.",
    },
  },
  personPanel: {
    open: (name) => `Abrir a ${name}`,
    makeAdmin: "Hacer administrador",
    makeAdminEffect: (name) =>
      `${name} verá y podrá cambiar todo en esta oficina: las horas de todos, el horario, las facturas y esta lista. Un administrador no marca entrada: se quitarán sus turnos de hoy en adelante que no hayan empezado.`,
    madeAdmin: (n) =>
      n === 0
        ? "Guardado. No tenía turnos por delante."
        : n === 1
          ? "Guardado. Se quitó 1 turno por delante."
          : `Guardado. Se quitaron ${n} turnos por delante.`,
    onTheClock:
      "Está trabajando ahora. Primero termina su tiempo en Horas o pídele que marque salida.",
    makeWorker: "Hacer trabajador",
    makeWorkerEffect: (name) =>
      `${name} ya no abrirá esta oficina: solo su propia semana, sus horas y Yo.`,
    ownRole: "Tu propio rol lo cambia otro administrador.",
    location: "Ubicación al marcar",
    locationExplain:
      "Si al marcar se anota dónde está el teléfono. “Como la empresa” sigue el ajuste de todos.",
    locationAs: { company: "Como la empresa", on: "Activado", off: "Desactivado" },
    asCompany: (on) => `Como la empresa: ${on ? "activado" : "desactivado"}`,
    changeLocation: "Cambiar la ubicación al marcar",
    turnOn: "Activar",
    turnOff: "Desactivar",
    arrival: "Reloj por notificación",
    arrivalExplain:
      "Si su teléfono le ofrece el reloj cuando llega a una obra programada o se va de ella. Su teléfono le pregunta antes de empezar.",
    signingIn: "Inicio de sesión",
    whatTheyCanDo: "Qué puede hacer",
    contactNumber: (number) => `Contacto: ${number}`,
    noNumber: "No hay ningún número anotado.",
    whileDeactivated: "Primero vuelve a activar a esta persona para cambiar esto.",
    theirWeek: "Su semana en Horas",
    invitation: "Invitación",
    invitationExplain:
      "Todavía no ha iniciado sesión. Mándale dónde obtener la aplicación: el mensaje ya está escrito, en inglés y en español, listo para enviar con los botones de abajo.",
    invitedOn: (day) => `Invitación del ${day}`,
    sendByWhatsApp: "Enviar por WhatsApp",
    sentIt: "Ya lo envié",
    markedSent: "Marcado como enviado. Dirá verificado cuando inicie sesión.",
    invitedNote: (name) =>
      `${name} ya tiene invitación. Ahora dile dónde obtener la aplicación.`,
    sendByEmail: "Enviar por correo",
    emailGoesTo: (email) => `Por correo, TRADER manda el mismo mensaje a ${email}.`,
    emailed: (email) => `Enviada a ${email}.`,
    byWhatsApp: (by, at) => `Por WhatsApp de ${by}, ${at}`,
    copiedBy: (by, at) => `Copiado por ${by}, ${at}, aún\u00a0sin\u00a0enviar`,
    openedBy: (by, at) =>
      `Abierto en WhatsApp por ${by}, ${at}, aún\u00a0sin\u00a0enviar`,
    byEmail: (by, at) => `Por correo, enviada por ${by}, ${at}`,
    emailNotSent: (by, at) => `El correo no salió (lo intentó ${by}, ${at})`,
    refused: {
      id_conflict: "No se pudo completar. Inténtalo de nuevo.",
      deactivated: "Esta persona está desactivada. No se envió nada.",
      signed_in: "Ya inició sesión. No se envió nada.",
      no_email: "No tiene correo anotado.",
      no_number: "No tiene número de acceso anotado.",
      no_link:
        "Este servidor no tiene una dirección propia a la cual enlazar. No se envió nada.",
      too_many: "Ya es suficiente correo por un día. Envíala de nuevo mañana.",
      company_closed: "Esta empresa de demostración no puede invitar a nadie.",
    },
    copyInvitation: "Copiar el mensaje",
    copied:
      "Copiado. Pégalo en un mensaje de WhatsApp para esa persona y luego pulsa Ya lo envié.",
    opened: "Cuando haya salido en WhatsApp, pulsa Ya lo envié.",
    addressesExplain:
      "Lo que escribe para iniciar sesión. Deja una vacía para quitarla: una de las dos siempre se queda.",
    adminAddresses:
      "Las direcciones de acceso de un administrador no se cambian aquí. Pide ayuda al soporte de TRADER: support@jpteq.app",
    signInNumberField: "Número de acceso",
    changeEmail: "Cambiar el correo",
    changeNumber: "Cambiar el número de acceso",
    changeEffect: (name, address) =>
      `Quien tenga ${address} podrá iniciar sesión como ${name}. La sesión de ${name} se cierra en todas partes y vuelve a iniciarla con esa dirección.`,
    sameEffect: (name, address) =>
      `${name} ya tiene ${address}. Esto comprueba que su acceso coincida. Si no coincide, se corrige, y su sesión se cierra en todas partes.`,
    removeEffect: (name, address) =>
      `${name} ya no iniciará sesión con ${address}, y su sesión se cierra en todas partes.`,
    addressChanged:
      "Cambiado. Su sesión se cerró, y de ahora en adelante inicia sesión con esa dirección.",
    addressMatched:
      "Su acceso ya coincide con esto. Su sesión se cerró, y podrá iniciarla de nuevo con esa dirección.",
    emailInvalid: "Escribe un correo, o déjalo vacío para quitarlo.",
    emailTakenBy: (name) => `${name} ya tiene ese correo. No se cambió nada.`,
    phoneTakenBy: (name) => `${name} ya tiene ese número de celular. No se cambió nada.`,
    addressRefused: {
      admin:
        "Las direcciones de acceso de un administrador no se cambian aquí. Pide ayuda al soporte de TRADER: support@jpteq.app",
      deactivated: "Esta persona está desactivada. No se cambió nada.",
      last_address: "Necesita una dirección para iniciar sesión. Dale primero la otra.",
      email_taken: "Otra persona ya tiene ese correo.",
      phone_taken: "Otra persona ya tiene ese número de celular.",
      address_held: "Esa dirección no se puede usar. No se cambió nada.",
      no_login:
        "Esta persona aún no tiene un acceso que cambiar. Se podrá cambiar cuando haya iniciado sesión.",
      company_closed:
        "Esta empresa de demostración no puede cambiar la dirección de nadie.",
    },
    signOutEverywhere: "Cerrar su sesión en todas partes",
    signOutEffect: (name) =>
      `La sesión de ${name} se cierra en todos sus teléfonos y navegadores en menos de un minuto, y vuelve a iniciarla con la misma dirección. No se pierde nada de lo que registró.`,
    signedOut:
      "Su sesión se cerró en todas partes. Podrá iniciarla de nuevo con la misma dirección.",
    signOutFailed:
      "Puede que eso no se haya hecho: su sesión puede seguir abierta. Intentarlo de nuevo es seguro.",
    signOutRefused: {
      admin: "La sesión de un administrador no se cierra desde aquí.",
      deactivated: "Esta persona está desactivada. No se cambió nada.",
      no_login:
        "Esta persona no tiene un acceso, así que nadie ha iniciado sesión como ella.",
      company_closed: "Esta empresa de demostración no puede cerrar la sesión de nadie.",
    },
    addressWas: {
      email: {
        given: (to, by, at) => `Correo ${to} dado por ${by}, ${at}`,
        changed: (from, to, by, at) =>
          `Correo cambiado de ${from} a ${to} por ${by}, ${at}`,
        removed: (from, by, at) => `Correo ${from} quitado por ${by}, ${at}`,
      },
      sign_in_phone: {
        given: (to, by, at) => `Número de acceso ${to} dado por ${by}, ${at}`,
        changed: (from, to, by, at) =>
          `Número de acceso cambiado de ${from} a ${to} por ${by}, ${at}`,
        removed: (from, by, at) => `Número de acceso ${from} quitado por ${by}, ${at}`,
      },
    },
  },
  onlyPerson: (name) => `Solo ${name}.`,
  showEveryone: "Mostrar a todos",

  emptyCustomers: "Todavía no hay clientes.",
  addCustomer: "Agregar cliente",
  addCustomerPrinted: "Sale en sus facturas, menos las notas",
  customerAdded: (name: string) => `Se agregó ${name}.`,
  jobsOf: (n, customer) =>
    n === 1 ? `1 obra de ${customer}` : `${n} obras de ${customer}`,
  address: "Dirección",
  phone: "Teléfono",
  companyPhoneHelp:
    "El equipo escribe a la oficina por WhatsApp a este número. Incluye el código de país; un número sin él se lee como de Estados Unidos.",
  notes: "Notas",
  jobsUnarchived: (n) =>
    `${n === 1 ? "1 obra de este cliente no está archivada" : `${n} obras de este cliente no están archivadas`}. ${n === 1 ? "Archívala" : "Archívalas"} primero.`,
  deactivateCustomerEffect:
    "No se podrá agregar ninguna obra nueva para este cliente. Sus obras anteriores se conservan.",

  remove: "Quitar",

  jobForm: {
    open: (name) => `Abrir ${name}`,
    editShort: "Editar",
    edit: (name) => `Editar ${name}`,
    openPage: "Abrir la página de la obra",
    changeStatus: "Cambiar el estado de la obra",
    notLoaded: "Esta obra no cargó.",
    leftList: {
      gone: (shown) => `Ya no está en ${shown}.`,
      show: "Verla en Todas",
    },
    added: (name) => `Se agregó ${name}.`,
    newCustomer: "+ Un cliente nuevo",
    newCustomerName: "Nombre del cliente nuevo",
    hoursWeek: "Horas esta\u00a0semana",
    hoursToDate: "Horas hasta\u00a0hoy",
    weekSoFar: (hours) => `${hours} esta semana`,
    toDateSoFar: (hours) => `${hours} hasta hoy`,
    notes: "Notas para el equipo",
    notesHint: "El equipo las ve en su teléfono, en la tarjeta de la obra.",
    location: "Ubicación (opcional)",
    locationHint:
      "Si la dejas vacía, la dirección se busca al guardar. Para corregirla, pega las coordenadas de un mapa, como 41.8240,\u00a0-71.4128, o una dirección de mapas que las muestre.",
    locationFromCrew:
      "Un administrador también puede fijarla desde la pestaña Equipo del teléfono, estando en la obra.",
    locationProblem: {
      empty: "Pega las coordenadas, o deja la ubicación vacía.",
      short_link:
        "Un enlace corto de mapas esconde las coordenadas. Ábrelo, mantén presionado el lugar en el mapa y copia los dos números que muestra.",
      unreadable:
        "Eso no es un par de coordenadas ni una dirección de mapas que las muestre. Se ve así: 41.8240,\u00a0-71.4128.",
      out_of_range: "Esos números no son un lugar: revisa las coordenadas.",
    },
    badRadius: `Escribe el radio en metros enteros, de ${MIN_JOBSITE_RADIUS_M} a ${MAX_JOBSITE_RADIUS_M}.`,
    found: (address) => `Encontrada: ${address}`,
    approximate: "Aproximada",
    approximateHint: "Google encontró parte de la dirección o su zona, no el edificio.",
    checkPin: "Revisa el pin en Google Maps",
    notFound:
      "No se encontró la dirección. Pega un enlace, o fija la ubicación desde el teléfono en la obra.",
    noAnswer:
      "Google no respondió, así que la ubicación no quedó fijada. Guarda esta obra de nuevo más tarde.",
  },
  jobPage: {
    gone: "No hay ninguna obra en esta dirección",
    thisWeek: "Esta semana",
    toDate: "Hasta hoy",
    steps: "Cómo va esta obra",
    step: {
      scheduled: "Turnos por venir",
      hoursRecorded: "Horas registradas",
      invoiced: "Facturada",
      paid: "Pagada",
    },
    next: {
      scheduled: "Lo siguiente: un turno",
      hoursRecorded: "Lo siguiente: las horas del equipo",
      invoiced: "Lo siguiente: facturarla",
      paid: "Lo siguiente: el pago",
    },
    done: (step) => `Hecho: ${step}`,
    notYet: (step) => `Todavía no: ${step}`,
    noHoursYet: "Sin horas todavía.",
    drafts: (n, total) => `${n === 1 ? "1 borrador" : `${n} borradores`}, total ${total}`,
    owedOne: (amount, invoice) => `Por cobrar: ${amount} en ${invoice}`,
    owedMany: (amount, n) => `Por cobrar: ${amount} en ${n} facturas`,
    schedule: "Poner turnos",
    createInvoice: "Crear factura",
    openDraft: "Abrir su borrador",
    noHoursClosed:
      "No se registraron horas en esta obra, así que no hay nada que facturar.",
    waitingForHours:
      "Las horas aparecen aquí cuando el equipo marca entrada en esta obra.",
    people: "Personal",
    onItNow: "Aquí ahora",
    scheduledThisWeek: "Con turno esta semana",
    noPeople: "Nadie tiene turno en esta obra esta semana, y nadie tiene horas en ella.",
    noInvoices: "Todavía no hay facturas de esta obra.",
    location: "Ubicación",
    noLocationYet: "Sin ubicación todavía.",
    setLocation: "Fijar la ubicación",
    locationIs: (pair, radius) => `${pair}, a menos de ${radius} m`,
    locationFrom: {
      google: "Encontrada por Google a partir de la dirección",
      pasted: "Pegada en la oficina",
      phone: "Fijada desde el teléfono, estando en la obra",
    },
    checkPin: "Revisa el pin en Google Maps",
    none: "Ninguna",
    openJob: (name) => `${name}: cómo va la obra`,
  },
  emptyJobs: "No hay obras que mostrar.",
  noJobsYet: "Todavía no hay obras.",
  showAll: "Mostrar todo",
  addJob: "Agregar obra",
  job: "Obra",
  customer: "Cliente",
  chooseCustomer: "Elige un cliente",
  radiusM: "Radio (m)",
  show: "Mostrar",
  allJobs: "Todas",
  jobStatus: { open: "Abierta", complete: "Terminada", archived: "Archivada" },
  both: {
    jobAddress: "Obra, dirección",
    nameAddress: "Nombre, dirección",
    phoneEmail: "Teléfono, correo",
    nameEmail: "Nombre, correo",
    customerJob: "Cliente, obra",
    numberDue: "Número, vence",
  },
  saveDetails: "Guardar datos",
  setStatus: "Cambiar estado",
  archiveJobEffect:
    "La obra sale de la lista de obras de los teléfonos y nadie puede tener turno en ella. Sus horas y facturas se conservan.",
  customerInactive: "Ese cliente está desactivado.",
  customerInactiveOnStatus:
    "Este cliente está desactivado. Reactívalo, o pasa primero la obra a otro cliente.",
  hasInvoices: "Esta obra tiene facturas; su cliente ya no puede cambiar.",
  archivedNote:
    "Las obras archivadas salen de la lista de los teléfonos en la siguiente sincronización; quien siga trabajando allí todavía puede marcar salida.",
  person: "Persona",
  chooseJob: "Elige una obra",
  planFrom: "Desde",
  planThrough: "Hasta",
  date: "Fecha",

  hoursRange: "Elige hasta 31 días, el primero no después del último.",
  emptyHours: "No hay horas registradas para esta persona en estos días.",
  hoursOpenHere:
    "No puede marcar entrada de nuevo hasta que ese tiempo se termine o se corrija.",
  hoursOpenSince: (day) =>
    `Sigue trabajando desde el ${day}. No puede marcar entrada de nuevo hasta que ese tiempo se termine o se corrija.`,
  sessionCounts: {
    eligible: "Cuenta",
    voided: "Anulada",
  },
  flags: "Avisos",
  flagCount: (n, names) => (n === 1 ? `1 aviso: ${names}` : `${n} avisos: ${names}`),
  entryTypes: {
    started: "Entrada",
    paused: "Inicio de descanso",
    resumed: "Fin de descanso",
    ended: "Salida",
    voided: "Anulación",
  },
  dayOf: (name, day) => `${name}, ${day}`,
  entryWas: (time) => `Antes: ${time}`,
  entryBy: (name) => `Lo anotó ${name}`,
  entryReceived: (when) => `recibido el ${when}`,
  noLocation: "Sin ubicación",
  offSite: "Fuera de la obra",
  previewWorked: (worked) => `Estas horas dan ${worked} trabajadas.`,
  previewOpen: (worked) =>
    `Estas horas dan ${worked} trabajadas hasta ahora, sin salida.`,
  previewNone: "Escribe todas las horas, en orden, para ver cuánto dan.",
  entryVoids: "Anula este tiempo",
  reasonTags: {
    offline: "Enviado después",
    corrected: "Corregido",
    user_timed: "Hora puesta a mano",
    location: "Ubicación",
    clock_skewed: "Reloj erróneo",
    unscheduled: "Fuera del horario",
    ended_on_break: "Salida en descanso",
    long_stretch: `Tramo de más de ${LONG_STRETCH_HOURS} horas`,
  },
  reconRules:
    "El tiempo de un día en una obra se suma primero y después se redondea a la centésima de hora.",
  workDatesIn: (zone) => `Días de trabajo en ${zone}.`,
  noHoursYet: "Todavía no ha terminado ninguna hora en estos días.",
  hoursValue: (hours) => `${hours}\u00a0h`,
  emptyReconciliation:
    "No hay horas registradas en estos días. Elige otras fechas arriba.",

  correct: "Corregir",
  correctionOf: (job, started) => `Corregir ${job}, ${started}`,
  correctionExplain:
    "Cambia una hora o la obra, o agrega un registro que falta. Cada cambio es un registro nuevo y cuenta de inmediato.",
  correctionStop: "Escribe a qué hora terminó. Aquí no se pone ninguna hora por ti.",
  addEntry: "Agregar un registro",
  addedEntryType: (n) => `Registro ${n}`,
  addedEntryTime: (n) => `Hora del registro ${n}`,
  saveCorrection: "Guardar corrección",
  correctionSaved: "Guardado.",
  correctionSavedOn: (day) => `Guardado en otro día: ${day}.`,
  correctionNotSaved: (why) => `No se guardó. ${why}`,
  correctionUnknown:
    "No pudimos saber si eso se hizo. Revisa las horas de ese día antes de intentarlo de nuevo.",
  correctionBadTime:
    "Escribe una fecha, de 2000 a 2099, y una hora. Una hora que los relojes se saltaron ese día no se puede usar.",
  correctionTooMany: "Máximo 20 cambios a la vez. Guarda algunos y después haz el resto.",
  correctionUnsent:
    "No pudimos saber si eso se hizo. Inténtalo de nuevo: se envía la misma corrección, así que no puede quedar anotada dos veces.",
  correctionChanged:
    "Estos registros cambiaron desde que se mostraron. Ya se actualizaron: revísalos y corrige de nuevo.",
  voidSession: "Anular este tiempo",
  voidSessionEffect:
    "Este tiempo dejará de contar. Si sigue abierto, primero se marca la salida. Sus registros se conservan.",
  addMissingHours: "Agregar horas que faltan",
  missingHoursExplain:
    "Horas que nadie registró: una entrada y, cuando se sabe, la salida. Cuentan de inmediato, con el aviso de hora puesta a mano.",
  missingNoBreak: "No se registra ningún descanso con ellas.",
  missingFromShift: "Puesto a partir de su turno de ese día. Cambia lo que sea distinto.",
  missingClockIn: "Entrada",
  missingClockOut: "Salida (opcional)",
  addHours: "Agregar horas",
  correctionRejected: {
    no_open_session:
      "No estaba trabajando a esa hora para uno de estos registros. Revisa las horas.",
    session_already_open:
      "Ya estaba trabajando a esa hora. Termina o corrige primero ese tiempo.",
    not_paused: "Un fin de descanso necesita antes un inicio de descanso.",
    already_paused: "Ya está en descanso a esa hora.",
    target_missing:
      "Estos registros cambiaron desde que se mostraron. Muéstralos de nuevo y después corrige.",
    target_is_correction:
      "Estos registros cambiaron desde que se mostraron. Muéstralos de nuevo y después corrige.",
    correction_of_void: "Una anulación no se puede corregir.",
    correction_type_mismatch:
      "Estos registros cambiaron desde que se mostraron. Muéstralos de nuevo y después corrige.",
    correction_job_mismatch: "Solo una entrada puede pasar a otra obra.",
    void_target_not_started:
      "Estos registros cambiaron desde que se mostraron. Muéstralos de nuevo y después corrige.",
    already_voided: "Este tiempo ya está anulado.",
    breaks_following_event:
      "Esa hora dejaría un registro fuera de orden con los que siguen. Cámbialos en la misma corrección.",
    correction_superseded:
      "Estos registros cambiaron desde que se mostraron. Muéstralos de nuevo y después corrige.",
    correction_moves_session:
      "Esa hora pasaría un registro a otro tramo de trabajo. Déjalo entre su propia entrada y su salida.",
    job_id_mismatch:
      "Un registro agregado debe ser de la misma obra que el resto de ese tiempo.",
    id_conflict: "No se pudo completar. No se guardó nada. Guarda de nuevo.",
    time_in_future: "Una de estas horas todavía no ha pasado.",
    correction_stale:
      "Estos registros cambiaron desde que se mostraron. Ya se actualizaron: revísalos y corrige de nuevo.",
    void_leaves_session_open:
      "Este tiempo sigue abierto; anularlo solo dejaría a la persona trabajando. Actualiza y vuelve a anularlo.",
    admin_session_open:
      "Esa persona es administrador, y un administrador no marca entrada. Agrega sus horas con una entrada y una salida.",
  },

  week: {
    thisWeek: "Esta semana",
    dates: "Fechas",
    otherDates: "Otras fechas",
    recorded: "Registradas",
    flaggedOnly: "Solo con avisos",
    show: "Mostrar estas fechas",
    caption: (range) => `Horas por persona y día, ${range}`,
    listCaption: (range) => `Horas por persona, fecha y obra, ${range}`,
    total: "Suma, h",
    allPeople: "Todos",
    openDay: (name, day) => `${name}, ${day}: abrir los registros`,
    openBlank: (name, day) => `${name}, ${day}: sin horas, abrir el día`,
    openHeading: "Siguen trabajando",
    openSince: (name, job, day) => `${name} en ${job}, desde el ${day}`,
    openExplain:
      "Todavía no hay salida, así que este tiempo no está en ninguna cifra de abajo.",
    nowHeading: "Trabajando ahora:",
    nowAt: (name, job) => `${name} en ${job}`,
    nowExplain: "Este tiempo todavía no está en ninguna cifra.",
    stillOpenBadge: "trabajando",
    emptyFlagged: "No hay avisos en estos días.",
    nothingElseFlagged: "No hay más avisos en estos días.",
    flaggedDay: (n, of) => `día con aviso ${n} de ${of}`,
    previousFlagged: "Día con aviso anterior",
    nextFlagged: "Día con aviso siguiente",
    correctFrom: (time) => `Corregir desde ${las(time)} ${time}`,
    totalOn: (range) => `Suma, ${range}:`,
    asksForLook: "Pide revisión",
    askingDays: (n, range) => `${n} ${n === 1 ? "día" : "días"}, ${range}`,
    sentLaterOnly: (n) =>
      n === 1
        ? "Otro día solo se envió después, desde el teléfono. Ahí no hay nada que hacer."
        : `Otros ${n} días solo se enviaron después, desde el teléfono. Ahí no hay nada que hacer.`,
    planned: (hours) => `Planeado: ${hours}`,
    plannedNone: "Planeado: sin turno este día.",
    flagsLine: (sentLater) =>
      "Todos los registros cuentan. Un aviso con número pide revisión." +
      (sentLater === 0
        ? ""
        : sentLater === 1
          ? " Otro día solo se envió después, desde el teléfono; el día dice qué registros."
          : ` Otros ${sentLater} días solo se enviaron después, desde el teléfono; el día dice qué registros.`),
    noCrew:
      "No hay personal activo, así que no hay horas que mostrar. Agrega a las personas que trabajan contigo.",
    export: "Exportar para nómina",
    exportTitle: "Exportar horas para nómina",
    exportTotal: (hours) => `${hours}\u00a0h en total`,
    exportFlagged: (n) =>
      n === 0
        ? "Ningún registro pide revisión."
        : n === 1
          ? "1 registro pide revisión."
          : `${n} registros piden revisión.`,
    exportOpen: (n) =>
      n === 0
        ? "Nadie sigue trabajando."
        : n === 1
          ? "1 persona sigue trabajando. Ese tiempo no está en el archivo."
          : `${n} personas siguen trabajando. Ese tiempo no está en el archivo.`,
    exportHolds:
      "Una fila por persona, día y obra, con los avisos de cada fila. Solo horas: sin tarifas y sin pagos. Nada queda fijo: las mismas fechas más adelante dan las horas como estén entonces.",
    download: "Descargar CSV",
    exportNothing:
      "No hay horas registradas en estos días, así que no hay nada que descargar.",
    downloaded: (filename) => `Se guardó ${filename}.`,
    exportFailed: "No se pudo hacer el archivo. Revisa la conexión e inténtalo de nuevo.",
  },

  hours: "Horas",
  timesIn: (zone) => `Horas en ${zone}.`,
  worked: "Trabajado",
  breaks: "Descansos",
  stillOpen: "Sigue trabajando",
  duration: (h, m) => `${h}\u00a0h\u00a0${String(m).padStart(2, "0")}\u00a0min`,

  adminAddressesCaption: "Pide al soporte de TRADER que lo cambie: support@jpteq.app",
  signInNumber: "Número de acceso",
  signInNumberCaption:
    "Tu código para iniciar sesión se envía aquí. La oficina lo cambia.",
  save: "Guardar",
  change: "Cambiar",
  saved: "Guardado.",
};
