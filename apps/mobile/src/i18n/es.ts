import { EARLY_MINUTES } from "@trader/api/contract";

import type { Catalog } from "./catalog";

// "a la 1:15", "a las 2:30": the article follows the hour. A time ending in "a. m." or "p. m."
// already ends a sentence with its period.
const las = (time: string) => (/^1:/.test(time) ? "la" : "las");
const end = (text: string) => (text.endsWith(".") ? text : `${text}.`);
// A time held to one line: "5:00 p. m." never parts from its "p. m.".
const NBSP = String.fromCharCode(0xa0);
const nb = (time: string) => String(time).replace(/ /g, NBSP);

export const es: Catalog = {
  appName: "TRADER",
  loading: "Cargando…",
  saving: "Guardando…",
  retry: "Intentar de nuevo",
  sheet: {
    close: "Cerrar",
    ask: "Lo que cambiaste aquí no está guardado. ¿Descartarlo?",
    keep: "Seguir editando",
    discard: "Descartar",
    kept: "Lo que elegiste se queda aquí.",
  },
  signIn: {
    title: "Acceso del equipo",
    google: "Continuar con Google",
    apple: "Continuar con Apple",
    or: "o",
    keySignIn: (name) => `Iniciar sesión con ${name}`,
    helper: "Te enviaremos un código.",
    address: "Número de celular o correo",
    send: "Envíame un código",
    sending: "Enviando…",
    badAddress: "Escribe un número de celular de diez dígitos o un correo.",
    codeTitle: "Escribe el código",
    codeTexted: (number) => `Lo enviamos por mensaje de texto al ${number}.`,
    codeEmailed: "Lo enviamos por correo a",
    code: "Código",
    digits: (count) => `${count} dígitos`,
    checking: "Revisando…",
    submit: "Iniciar sesión",
    resend: "Enviar otro código",
    resendIn: (seconds) => `Enviar otro código en ${seconds} s`,
    change: "Usar otro número o correo",
    lastNumber: "La última vez en este teléfono iniciaste sesión con este número.",
    lastEmail: "La última vez en este teléfono iniciaste sesión con este correo.",
    sendToNumber: (number) => `Enviar un código al ${number}`,
    sendToEmail: (email) => `Enviar un código a\n${email}`,
    codeResent: "Te enviamos un código nuevo.",
    notAdded: "Ninguna empresa ha agregado este acceso. Pregunta en la oficina.",
    notAddedApple:
      "Apple no compartió un correo que tenga la oficina. Si usaste Ocultar mi correo, abre Configuración, toca tu nombre y luego Iniciar sesión con Apple, TRADER y Eliminar. Después inténtalo de nuevo y comparte tu correo. O inicia sesión con tu número o tu correo.",
    keyGone: (name) =>
      `Ya no puedes iniciar sesión con ${name} en este teléfono. Usa un código en su lugar.`,
    codeWrong: "Ese código no funcionó. Revísalo o pide uno nuevo.",
    codeExpired: "Ese código venció. Pide uno nuevo.",
    tooMany: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
    locked:
      "Este acceso está bloqueado por ahora. Inténtalo más tarde o pregunta en la oficina.",
    failed: "No se pudo completar. Revisa tu conexión e inténtalo de nuevo.",
    trouble: "¿Problemas para iniciar sesión?",
    troubleNoCode:
      "¿No llegó el código? Espera 30 segundos y pide otro. También puedes usar tu correo si la oficina lo tiene.",
    troubleNewPhone: "¿Teléfono nuevo? Inicia sesión con un código, como la primera vez.",
    troubleNeverInvited:
      "¿Nunca te invitaron? Solo la oficina puede agregarte. Pregúntales.",
    demo: "Tengo un código de demostración",
    demoHelp:
      "Solo para la empresa de demostración. No se envía ningún mensaje de texto.",
    demoPhone: "Número de celular de demostración",
    demoCode: "Código de demostración",
    demoSubmit: "Iniciar sesión en la demostración",
    badDemo: "Ese número y ese código no son de una cuenta de demostración.",
    back: "Atrás",
    unavailable: "El inicio de sesión todavía no es parte de esta versión.",
    developmentOnly:
      "Inicio de sesión de desarrollo: no se envía ningún código, y el código es 123456. No está en una versión publicada.",
  },
  biometric: {
    names: { faceId: "Face ID", touchId: "Touch ID", fingerprint: "huella digital" },
    offerTitle: "Inicia sesión más rápido",
    offerBody: (name) =>
      `La próxima vez, inicia sesión con ${name} en lugar de un código. También sirve la clave de desbloqueo de tu teléfono.`,
    prompt: "Iniciar sesión en TRADER",
    turnOn: (name) => `Activar ${name}`,
    notNow: "Ahora no",
    failed: "No se pudo completar. Puedes activarlo después en la pestaña Yo.",
    meLabel: (name) => `Iniciar sesión con ${name}`,
    meOn: "Activado. Solo en este teléfono. Cerrar sesión lo conserva.",
    meOff: "Desactivado. Solo en este teléfono. Cerrar sesión lo conserva.",
  },
  tabs: {
    today: "Hoy",
    week: "Semana",
    schedule: "Horario",
    invoices: "Facturas",
    crew: "Equipo",
    me: "Yo",
  },
  kept: {
    needsConnection: "Un cambio necesita conexión.",
    asOf: (time) =>
      `${end(`Así estaba a ${las(time)} ${nb(time)}`)} Se vuelve a leer cuando este teléfono llegue a la oficina.`,
    asOfDay: (day, time) =>
      `${end(`Así estaba el ${day} a ${las(time)} ${nb(time)}`)} Se vuelve a leer cuando este teléfono llegue a la oficina.`,
    refusedAsOf: (time) =>
      end(
        `El sistema de la oficina no aceptó este inicio de sesión. Así estaba a ${las(time)} ${nb(time)}`,
      ),
    refusedAsOfDay: (day, time) =>
      end(
        `El sistema de la oficina no aceptó este inicio de sesión. Así estaba el ${day} a ${las(time)} ${nb(time)}`,
      ),
  },
  schedule: {
    title: "Horario",
    offline:
      "El horario necesita conexión. No se muestra nada hasta que este teléfono llegue a la oficina.",
    previousWeek: "Semana anterior",
    nextWeek: "Semana siguiente",
    daySpoken: (day, shifts) =>
      `${day}, ${shifts === 1 ? "1 turno" : `${shifts} turnos`}`,
    todaySpoken: (day, shifts) =>
      `Hoy, ${day}, ${shifts === 1 ? "1 turno" : `${shifts} turnos`}`,
    today: "Hoy",
    empty: (day) => `Nadie tiene turno el ${day}. Agrega uno con el botón de abajo.`,
    add: "Agregar un turno",
    addOn: (day) => `Agregar un turno el ${day}`,
    started: "Empezado",
    deactivated: "Desactivada",
    shiftOf: (name) => `Turno de ${name}`,
    day: "Día",
    save: "Guardar el turno",
    remove: "Quitar el turno",
    lockedExplain:
      "Alguien marcó entrada en este turno, así que su obra, su día y su inicio quedan fijos. Puede terminar antes. Las horas registradas no cambian: marca salida en su propio teléfono.",
    endEarlyAt: "Termina a las",
    endEarly: "Terminar antes",
    endedEarly: "El turno ahora termina antes.",
    notAfterStart: "Elige una hora posterior al inicio del turno.",
    unchanged: "No cambió nada.",
    did: {
      added: (name, day) => `Turno agregado para ${name} el ${day}.`,
      moved: (name, day) => `El turno de ${name} se movió al ${day}.`,
      changed: (name, hours) => end(`El turno de ${name} cambió a ${hours}`),
      removed: (name, day) => `Se quitó el turno de ${name} del ${day}.`,
    },
    undo: "Deshacer",
    undoing: "Deshaciendo…",
    undoneChange: "Deshecho: el turno quedó como estaba.",
    undoneAdd: "Deshecho: no se agregó nada.",
    notUndone: (why) => `No se pudo deshacer. ${why}`,
    notSaved: (why) => `No se guardó nada. ${why}`,
    changedTo: (value) => `En otra pantalla se cambió a: ${value}`,
  },
  invoices: {
    title: "Facturas",
    outstanding: "por cobrar",
    overdue: (amount) => `${amount} vencido`,
    nothingOwed: "Nada por cobrar.",
    offline:
      "Las facturas necesitan conexión. No se muestra nada hasta que este teléfono llegue a la oficina.",
    empty:
      "Todavía no hay facturas. Se preparan y se emiten en la oficina, y aparecen aquí cuando lo están.",
    truncated: (shown) =>
      `Se muestran las ${shown} más recientes. La oficina tiene las demás, en la página de cada obra.`,
    number: (n) => `Factura ${n}`,
    status: {
      draft: "Borrador",
      issued: "Emitida",
      partly_paid: "Pagada en parte",
      paid: "Pagada",
      overdue: "Vencida",
      void: "Anulada",
    },
    notSent: "Sin enviar",
    owes: (amount) => `${amount} por cobrar`,
    comesTo: (amount) => `Suma ${amount}`,
    rowSpoken: (title, customer, status, figure) =>
      `${title}, ${customer}, ${status}, ${figure}`,
    back: "Facturas",
    invoiceOffline:
      "Esta factura necesita conexión. No se muestra nada hasta que este teléfono llegue a la oficina.",
    draftHere:
      "Un borrador se escribe y se emite en la oficina. Aquí solo se puede leer.",
    voidHere: "Esta factura está anulada. Conserva su número y ya no se envía.",
    customer: "Cliente",
    job: "Obra",
    issuedOn: (day) => `Emitida el ${day}`,
    dueOn: (day) => `Vence el ${day}`,
    lines: "Líneas",
    lineOf: (quantity, price) => `${quantity} × ${price}`,
    subtotal: "Subtotal",
    tax: "Impuesto",
    total: "Total",
    owed: (amount) => `${amount} por cobrar`,
    paidInFull: "Pagada por completo",
    payments: "Pagos",
    noPayments: "Todavía no se ha anotado ningún pago.",
    paymentLine: (amount, day, method) => `${amount} · ${day} · ${method}`,
    reversal: "Anulación de pago",
    reversed: "Pago anulado",
    sends: "Correos",
    noSends: "Todavía no se ha enviado.",
    neverSent: "Nunca se envió.",
    sentTo: (to, day, time) =>
      end(`Enviada a ${to} el ${day} a ${las(time)} ${nb(time)}`),
    failedTo: (to, day, time) =>
      end(`Falló: no se envió a ${to} el ${day} a ${las(time)} ${nb(time)}`),
    pdf: "Ver el PDF",
    pdfOpening: "Abriendo el PDF…",
    pdfFailed: "No se pudo abrir el PDF. Inténtalo de nuevo, o descárgalo en la oficina.",
    email: "Enviar por correo al cliente",
    emailOf: (n) => `Enviar la factura ${n} por correo`,
    emailExplain:
      "Envía esta factura como PDF. Cada envío queda anotado aquí, haya salido o no.",
    sendTo: "Enviar a",
    send: "Enviar factura",
    sending: "Enviando…",
    sent: (to) => `Enviada a ${to}.`,
    badAddress: "Escribe una dirección de correo, como nombre@ejemplo.com.",
    sendProblem: {
      mail_not_configured:
        "El correo todavía no está configurado para esta oficina. No se envió nada.",
      recipient_not_allowed:
        "Este sistema no puede enviar a esa dirección. No se envió nada.",
      provider_refused:
        "El servicio de correo rechazó el mensaje. Revisa la dirección y envíala de nuevo.",
      provider_unreachable:
        "No se pudo llegar al servicio de correo. Envíala de nuevo en un momento.",
      not_issued:
        "Esta factura es un borrador, así que no hay nada que enviar. Emítela en la oficina.",
      void: "Esta factura está anulada, así que no se envía.",
      id_conflict:
        "Puede que el correo anterior se haya enviado. Revisa los correos de la factura antes de enviarla otra vez.",
      not_sent: "No se pudo completar. Envíala de nuevo.",
      failed:
        "No llegó respuesta. Revisa la conexión de este teléfono e inténtalo de nuevo: el mismo correo nunca se envía dos veces.",
    },
    pay: "Anotar un pago",
    payOf: (n) => `Anotar un pago en la factura ${n}`,
    payExplain:
      "Una nota del dinero que pagó el cliente. TRADER no cobra ni mueve dinero.",
    amount: "Importe",
    paidOn: "Pagado el",
    earlierDay: "Un día antes",
    laterDay: "Un día después",
    method: "Forma de pago",
    lastMethod: (method) => `Su último pago fue con ${method}, así que está elegido.`,
    methods: {
      check: "Cheque",
      cash: "Efectivo",
      card: "Tarjeta",
      bank_transfer: "Transferencia bancaria",
      other: "Otro",
    },
    note: "Nota (opcional)",
    record: "Anotar pago",
    recording: "Anotando…",
    recorded: (amount, n) => `Pago de ${amount} anotado en la factura ${n}.`,
    payProblem: {
      bad_amount: "Escribe el importe pagado, mayor que cero.",
      overpaid: (owed) => `Eso es más que los ${owed} que quedan por cobrar.`,
      not_issued:
        "Esta factura es un borrador, así que todavía no se le puede anotar un pago.",
      void: "Esta factura está anulada, así que no se le anota ningún pago.",
      id_conflict:
        "Puede que el pago anterior se haya anotado. Revisa los pagos antes de anotarlo otra vez.",
      failed:
        "No llegó respuesta. Revisa la conexión de este teléfono e inténtalo de nuevo: el mismo pago nunca se anota dos veces.",
    },
    cancel: "Cancelar",
  },
  today: {
    title: "Hoy",
    atPlace: (job) => `Estás en ${job}, así que está elegida. Elige otra para cambiarla.`,
    jobs: "Tus obras",
    noJobs: "Todavía no hay ninguna obra abierta.",
    aboutJob: (job) => `Dirección y notas de ${job}`,
    nothingLoaded: {
      offline:
        "Este teléfono todavía no ha cargado tus obras. Conéctate e inténtalo de nuevo.",
      failed:
        "Este teléfono todavía no ha cargado tus obras. No se pudo completar. Inténtalo de nuevo.",
      update: "Actualiza la aplicación para cargar tus obras.",
      paused:
        "El sistema de la oficina pausó la aplicación por ahora. Inténtalo más tarde.",
      signIn:
        "El sistema de la oficina no aceptó este inicio de sesión. Inicia sesión de nuevo.",
    },
    off: "No estás trabajando.",
    working: (job, since) => end(`Trabajando en ${job} desde ${las(since)} ${since}`),
    paused: (job) => `En descanso en ${job}.`,
    clockIn: "Marcar entrada",
    clockInAt: (job) => `Marcar entrada en ${job}`,
    pickToClockIn: "Elige una obra arriba para marcar entrada.",
    clockOut: "Marcar salida",
    pause: "Empezar descanso",
    resume: "Terminar descanso",
    switchTo: (job) => `Cambiar a ${job}`,
    hoursToday: (hours) => `${hours} trabajadas hoy`,
    timerSpoken: (hours, minutes) =>
      `${hours} ${hours === 1 ? "hora" : "horas"}, ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`,
    shiftNow: (job, start, end) => `Tu turno: ${job}, ${start}–${end}.`,
    shiftLater: (job, start) =>
      `${end(`Tu próximo turno es en ${job} a ${las(start)} ${start}`)} Puedes marcar entrada ${EARLY_MINUTES} minutos antes.`,
    noMoreShifts: "No tienes más turnos hoy.",
    noShift: "No tienes turno hoy.",
    tomorrow: (day) => `Mañana · ${day}`,
    attention: "Requiere atención",
    // One piece that breaks only between its two times, before the "a".
    shiftHours: (start, end) => `De${NBSP}${nb(start)} a${NBSP}${nb(end)}`,
    onTheClock: "Trabajando",
    onBreak: "En descanso",
    beforeBreak: "trabajadas antes del descanso",
    since: (time) => `Desde ${las(time)} ${time}`,
    switchJob: "Cambiar de obra",
    switchTitle: "¿A qué obra cambias?",
    switchNow: "Cambias en cuanto tocas una obra.",
    clockOutTitle: "¿Marcar salida?",
    clockOutBody: (hours, job) => `${hours} trabajadas en ${job}.`,
    clockOutBreak: (time, day) =>
      `${end(`Estás en descanso desde ${day === null ? "" : `el ${day} a `}${las(time)} ${time}`)} Ese tiempo no se cuenta.`,
    keepWorking: "Seguir trabajando",
    earlier: (job, day) => `Sigues trabajando en ${job} desde el ${day}.`,
    askToCorrect: "Marca salida ahora y luego pide a la oficina que corrija la hora.",
    clockOutNow: "Marcar salida ahora",
    whatsAppSpoken: "Escribir a la oficina por WhatsApp",
    captured: "Guardado en este teléfono",
    notSaved: "No se guardó. Inténtalo de nuevo.",
    job: {
      address: "Dirección",
      noAddress: "La oficina no ha puesto una dirección.",
      openMaps: "Abrir en mapas",
      notes: "Notas de la oficina",
      noNotes: "No hay notas para esta obra.",
    },
  },
  entry: {
    types: {
      started: "Entrada",
      paused: "Inicio de descanso",
      resumed: "Fin de descanso",
      ended: "Salida",
    },
    unsent: "Se enviará cuando TRADER esté abierto y haya conexión.",
    refusals: {
      not_scheduled:
        "No tenías turno en esa obra a esa hora. Escribe a la oficina por WhatsApp para que agregue tus horas.",
      time_in_future: {
        started:
          "El reloj de este teléfono estaba adelantado. Pon la hora en automático y vuelve a marcar entrada. Escribe a la oficina por WhatsApp para que revise tus horas.",
        paused:
          "El reloj de este teléfono estaba adelantado. Pon la hora en automático y vuelve a empezar el descanso. Escribe a la oficina por WhatsApp para que revise tus horas.",
        resumed:
          "El reloj de este teléfono estaba adelantado. Pon la hora en automático y vuelve a terminar el descanso. Escribe a la oficina por WhatsApp para que revise tus horas.",
        ended:
          "El reloj de este teléfono estaba adelantado. Pon la hora en automático y vuelve a marcar salida. Escribe a la oficina por WhatsApp para que revise tus horas.",
        since:
          "El reloj de este teléfono estaba adelantado. Pon la hora en automático. Escribe a la oficina por WhatsApp para que revise tus horas.",
      },
      session_already_open:
        "Ya habías marcado entrada. Escribe a la oficina por WhatsApp para que revise tus horas.",
      no_open_session:
        "No habías marcado entrada. Escribe a la oficina por WhatsApp para que revise tus horas.",
      already_paused:
        "Ya estabas en descanso. Escribe a la oficina por WhatsApp para que revise tus horas.",
      not_paused:
        "No estabas en descanso. Escribe a la oficina por WhatsApp para que revise tus horas.",
      breaks_following_event:
        "La oficina ya tenía un registro posterior. Escribe a la oficina por WhatsApp para que revise tus horas.",
      job_id_mismatch:
        "Habías marcado entrada en otra obra. Escribe a la oficina por WhatsApp para que revise tus horas.",
      id_conflict:
        "La oficina ya tenía otro registro en su lugar. Escribe a la oficina por WhatsApp para que revise tus horas.",
      not_permitted:
        "Esa obra está cerrada. Escribe a la oficina por WhatsApp para que agregue tus horas.",
      invalid_record:
        "No se pudo leer. Escribe a la oficina por WhatsApp para que agregue tus horas.",
      other: (code) =>
        `Escribe a la oficina por WhatsApp para que agregue tus horas. Diles: ${code}.`,
    },
  },
  sync: {
    upToDate: "Todo está enviado.",
    unsent: (count) =>
      count === 1 ? "1 registro sin enviar." : `${count} registros sin enviar.`,
    offline: "Sin conexión.",
    keptHere: "Tus registros están guardados en este teléfono.",
    working: "Enviando…",
    paused:
      "El sistema de la oficina pausó el envío. Tus registros están guardados en este teléfono. Abre TRADER de nuevo más tarde para enviarlos.",
    readOnly:
      "El envío está en pausa por ahora. Tus registros están guardados en este teléfono.",
    updateRequired:
      "Actualiza la aplicación para enviar tus registros. Están guardados en este teléfono.",
    signInAgain:
      "Inicia sesión de nuevo para enviar tus registros. Están guardados en este teléfono.",
    signIn: "Inicia sesión de nuevo",
    signInNeeds: "Iniciar sesión necesita conexión.",
    wrongClock:
      "El reloj de este teléfono parece estar mal. Pon la hora en automático en los ajustes del teléfono.",
    now: "Enviar ahora",
    check: "Revisar ahora",
    checking: "Revisando…",
    chip: {
      sent: "Enviado",
      saved: "Guardado en el teléfono",
      sending: "Enviando",
      refused: "No aceptado",
      attention: "Requiere atención",
    },
    refusedNews: (count) =>
      count === 1
        ? "El sistema de la oficina no aceptó un registro. Toca No aceptado para ver por qué."
        : `El sistema de la oficina no aceptó ${count} registros. Toca No aceptado para ver por qué.`,
    waitingTitle: "Tus registros",
    nothingWaiting: "No hay nada pendiente en este teléfono.",
  },
  update: {
    title: "Actualiza TRADER",
    worker:
      "Esta versión ya no puede enviar tus registros. El reloj sigue funcionando: se guardan en este teléfono y se envían cuando actualices.",
    admin:
      "Esta versión ya no puede comunicarse con la oficina. Actualízala para seguir.",
    waiting: (count) =>
      count === 1
        ? "1 registro esperando en este teléfono."
        : `${count} registros esperando en este teléfono.`,
    get: "Obtener la actualización",
    keep: "Seguir marcando en este teléfono",
  },
  week: {
    title: "Semana",
    todayShift: (start, end) => `Hoy, de${NBSP}${nb(start)} a${NBSP}${nb(end)}`,
    next: (day, time, job) => `Sigue: ${day}, ${time}, ${job}`,
    noNext: "No tienes turnos por delante.",
    updated: (age) => `Actualizado ${nb(age)}.`,
    never: "Todavía no se ha cargado en este teléfono.",
    stale: "Puede estar desactualizado. Conéctate para revisarlo.",
    staleSignIn: "Puede estar desactualizado. Inicia sesión de nuevo para revisarlo.",
    shifts: "Tus turnos, las próximas dos semanas",
    shiftsShort: "Tus turnos, próximas 2 semanas",
    empty: "No tienes turnos. Escribe a la oficina por WhatsApp.",
    emptyNoChat: "No tienes turnos. Pregunta a la oficina.",
    today: "Hoy",
    hours: "Tus horas, las últimas dos semanas",
    hoursShort: "Tus horas, últimas 2 semanas",
    partOfWeek: "Parte de una semana",
    noHours: "No hay horas que mostrar.",
    open: "Trabajando",
    unscheduled: "Fuera del horario: la oficina puede revisarlo.",
    flags: {
      offline: "Sin conexión: se guardó en el teléfono y se envió después.",
      corrected: "Corregido: la oficina corrigió esto.",
      user_timed: "Hora puesta a mano: la hora se escribió, no se marcó.",
      location: "Ubicación: sin ubicación, o lejos de la obra.",
      clock_skewed: "Reloj erróneo: el reloj de este teléfono parecía estar mal.",
    },
  },
  reminders: {
    refused:
      "Este teléfono no deja que TRADER envíe notificaciones. Permítelas en los ajustes del teléfono.",
    channel: "Recordatorios de turno",
    startTitle: (job) => `Tu turno en ${job} empieza pronto`,
    startBody: (time) =>
      `${end(`Empieza a ${las(time)} ${time}`)} Marca entrada cuando llegues.`,
    endTitle: (job) => `Tu turno en ${job} terminó`,
    endBody: (time) => `Terminó a ${las(time)} ${time} y sigues trabajando.`,
    unsentClockOut: "Tu salida no se ha enviado",
    unsentHours: "Tus horas no se han enviado",
    unsentBody: "Abre TRADER donde haya señal.",
  },
  locationPage: {
    title: "La ubicación al marcar",
    body: "Cuando tocas para marcar entrada o salida, cambiar de obra, o empezar o terminar un descanso, TRADER anota dónde está el teléfono en ese momento: una sola posición.\n\nTu oficina ve si el toque fue en la obra. No ve un mapa, y la aplicación no te sigue entre un toque y otro.\n\nPuedes negarte: el reloj sigue funcionando, y tus registros quedan señalados como sin ubicación.",
    continue: "Continuar",
    meHelp:
      "Cerraste esta página, así que tus registros no llevan ubicación. Puedes abrirla de nuevo.",
    meOpen: "Abrir",
  },
  arrival: {
    title: "El reloj por notificación",
    body: "TRADER recopila datos de ubicación para ofrecerte marcar entrada y salida cuando llegas a una obra programada o te vas de ella, incluso con la aplicación cerrada o sin usar.\n\nTu teléfono es el que vigila, para las obras de tus turnos de hoy y de mañana. Llegar e irte no se registran, y nada se envía a tu oficina hasta que tocas la notificación y confirmas con Face ID o tu huella.\n\nEn la siguiente pantalla elige Siempre (iPhone) o Permitir todo el tiempo (Android).\n\nTu oficina lo activa y lo desactiva para ti. Puedes detenerlo cuando quieras en los ajustes del teléfono.",
    continue: "Continuar",
    toSettings: "Continuar a los ajustes",
    asks: {
      heading: "El teléfono te va a pedir:",
      notifications: "Notificaciones",
      whileUsing: "Ubicación mientras usas la aplicación",
      always: "Ubicación siempre, para tus obras",
      allows: "Lo que permite el teléfono:",
      allowed: "Permitido",
      notAllowed: "No permitido",
    },
    me: {
      on: "El reloj por notificación está activado. Tu oficina lo activa y lo desactiva.",
      setUp: "Tu oficina activó el reloj por notificación. Configúralo en este teléfono.",
      setUpAction: "Configurar",
      off: "El reloj por notificación está apagado. Tu oficina lo activa.",
    },
    needsKey: (name) => `Primero activa el inicio de sesión con ${name}.`,
    buildOff: "Esta versión de TRADER todavía no lo tiene.",
    weakOff:
      "El desbloqueo facial de este teléfono no es lo bastante seguro para confirmar el reloj. Usa una huella.",
    refused:
      "Se queda apagado: el teléfono no permitió lo que necesita. Permítelo en los ajustes del teléfono.",
    openSettings: "Abrir los ajustes del teléfono",
    channel: "Reloj por notificación",
    inTitle: (job) => `Estás en ${job}`,
    inBody: "Toca para marcar entrada.",
    outTitle: (job) => `Te fuiste de ${job}`,
    outBody: "Toca para marcar salida.",
    endBody: (time) =>
      `${end(`Terminó a ${las(time)} ${nb(time)}`)} Toca para marcar salida.`,
    promptIn: (job) => `Marcar entrada en ${job}`,
    promptOut: (job) => `Marcar salida de ${job}`,
    cancel: "Cancelar",
    nothing: {
      off: "No se anotó nada: el reloj por notificación está apagado.",
      used: "No se anotó nada: esa notificación ya se usó.",
      started: "No se anotó nada: ya marcaste entrada en ese turno.",
      gone: "No se anotó nada: ese turno ya no está en tu horario.",
      closed: "No se anotó nada: ese turno no está abierto para marcar entrada ahora.",
      onClock: "No se anotó nada: ya estás trabajando.",
      offClock: "No se anotó nada: no estás trabajando en esa obra.",
      unconfirmed: "No se anotó nada: no se confirmó.",
      error: "No se anotó nada: algo falló en el teléfono.",
    },
  },
  crew: {
    title: "Equipo",
    offline:
      "El equipo necesita conexión. No se muestra nada hasta que este teléfono llegue a la oficina.",
    empty: "Nadie tiene turno ni ha marcado entrada hoy.",
    byPerson: "Por persona",
    byJob: "Por obra",
    status: {
      working: "Trabajando",
      break: "En descanso",
      late: "Tarde",
      expected: "Por llegar",
      done: "Terminó",
    },
    clockSince: (time) => `Trabajando desde ${las(time)} ${time}`,
    noShift: "Sin turno hoy",
    earlierTitle: "Siguen trabajando desde otro día",
    earlierRow: (job, day) => `En ${job} desde el ${day}.`,
    addAny: "Agregar un turno hoy",
    person: {
      shifts: "Turnos de hoy",
      noShifts: "Sin turno hoy.",
      at: (job) => `En ${job}`,
      whatsAppSpoken: (name) => `Escribir a ${name} por WhatsApp`,
      noPhone: "No hay teléfono de esta persona.",
      add: "Agregar un turno hoy",
      move: "Mover a otra obra",
    },
    form: {
      who: "Quién",
      job: "Obra",
      noJobs: "No hay ninguna obra abierta.",
      start: "Empieza",
      end: "Termina",
      earlier: (what) => `${what}: 15 minutos antes`,
      later: (what) => `${what}: 15 minutos después`,
      addTitle: "Agregar un turno hoy",
      addSave: "Agregar el turno",
      added: "Turno agregado.",
      moveTitle: (name) => `Mover a ${name}`,
      moveFrom: (time) => `Desde ${las(time)} ${time} está en la obra que elijas.`,
      moveEndKept: (time) =>
        `Hasta ${las(time)} ${time}, cuando termina el turno en el que está.`,
      moveTell: "Avísale: cambia de obra en su propio teléfono.",
      moveSave: "Mover",
      moved: "Listo, movido.",
      cancel: "Cancelar",
      pickPerson: "Elige una persona.",
      pickJob: "Elige una obra.",
      lastFilled: "Están puestas su última obra y sus horas. Cambia lo que sea distinto.",
      noPeople: "No se pudo leer el equipo. Revisa tu conexión e inténtalo de nuevo.",
    },
    refusal: {
      schedule: "Ya tiene un turno a esa hora.",
      user_inactive: "Esta persona está desactivada.",
      user_admin: "Esta persona es administrador. Un administrador no tiene turnos.",
      job_archived: "Esta obra está archivada.",
      same_job: "Ya está en esa obra.",
      started: "Marcó entrada en ese turno después de la hora que elegiste.",
      clocked: "Alguien ya marcó entrada ese día, y esto cambiaría lo que lo permitió.",
      locked:
        "Alguien marcó entrada en este turno, así que no puede cambiar. Corrige sus horas en Horas, en la oficina.",
      stale: "Este turno cambió mientras tanto. Cierra esto e inténtalo de nuevo.",
      changed: "Este turno cambió en otra pantalla.",
      gone: "Este turno se quitó en otra pantalla.",
      not_earlier: "Elige una hora anterior al final que el turno tiene ahora.",
      failed: "No se pudo completar. Revisa tu conexión e inténtalo de nuevo.",
      unknown:
        "No pudimos saber si eso se hizo. Revisa tu conexión e inténtalo de nuevo: es seguro.",
      sign_in:
        "El sistema de la oficina no aceptó este inicio de sesión. Inicia sesión de nuevo.",
    },
    job: {
      here: "Aquí ahora",
      nobodyHere: "Nadie está trabajando aquí.",
      scheduled: "También aquí hoy",
      located: "Esta obra tiene ubicación.",
      notLocated: "Esta obra todavía no tiene ubicación.",
      setLocation: "Fijar aquí la ubicación de la obra",
      confirmTitle: "¿Fijar la ubicación aquí?",
      confirmBody: (job, metres) =>
        `Donde estás parado pasa a ser la ubicación de ${job}. Marcar entrada a más de ${metres} m deja un aviso para la oficina.`,
      confirm: "Fijarla aquí",
      locating: "Buscando dónde estás…",
      noFix:
        "Este teléfono no pudo saber dónde estás. Permite la ubicación para TRADER e inténtalo de nuevo afuera.",
      set: "Ubicación fijada.",
    },
  },
  age: {
    justNow: "ahora mismo",
    minutes: (n) => (n === 1 ? "hace 1 minuto" : `hace ${n} minutos`),
    hours: (n) => (n === 1 ? "hace 1 hora" : `hace ${n} horas`),
    days: (n) => (n === 1 ? "hace 1 día" : `hace ${n} días`),
  },
  addEmail: {
    title: "Agregar un correo",
    help: "Agrega un correo para iniciar sesión también con él. Le enviamos un código para comprobar que es tuyo.",
    email: "Correo",
    invalid: "Escribe un correo completo.",
    send: "Envíame un código",
    sending: "Enviando…",
    codeTitle: (email) => `Escribe el código que enviamos a ${email}`,
    codeHelp: "Sirve durante 10 minutos.",
    code: "Código",
    add: "Agregar el correo",
    adding: "Agregando…",
    again: "Enviar otro código",
    other: "Usar otro correo",
    cancel: "Cancelar",
    added: "Agregado. También puedes iniciar sesión con este correo.",
    refused: {
      company_closed: "La empresa de demostración no puede agregar un correo.",
      has_email: "Ya tienes un correo. La oficina lo cambia.",
      email_taken:
        "Alguien de tu empresa ya tiene este correo. Usa otro correo o pregunta en la oficina.",
      too_soon:
        "Se envió un código hace menos de un minuto. Espera un momento y vuelve a pedirlo.",
      not_sent: "No se pudo enviar el código. Revisa el correo e inténtalo de nuevo.",
      no_code: "Primero pide un código.",
      expired: "Ese código venció. Pide uno nuevo.",
      wrong_code: "Ese código no funcionó. Revísalo o pide uno nuevo.",
      too_many: "Demasiados intentos. Inténtalo de nuevo en un día.",
      address_held: "Este correo inicia sesión en otra cuenta. Usa otro correo.",
      failed:
        "No pudimos saber si eso se hizo. Revisa tu conexión e inténtalo de nuevo: es seguro.",
    },
  },
  adminToday: {
    attention: "Requiere atención",
    attentionClear: "Nada requiere atención.",
    stillOpen: (name, job, day) => `${name} sigue trabajando en ${job} desde el ${day}.`,
    fixInOffice: "Corrígelo en Horas, en la oficina.",
    late: (name, job, start) =>
      end(`${name} va tarde a ${job}, que empezó a ${las(start)} ${start}`),
    noNumber: "Sin número",
    onTheClock: "Trabajando ahora",
    nobodyWorking: "Nadie está trabajando.",
    at: (job, since) => `${job}, desde ${las(since)} ${since}`,
    onBreakAt: (job, since) =>
      end(`En descanso en ${job}. Trabajando desde ${las(since)} ${since}`),
    expected: "Por llegar",
    nobodyExpected: "Nadie está por llegar.",
    expectedAt: (job, start) => `${job}, desde ${las(start)} ${start}`,
    money: "Dinero",
    owed: (amount, invoices) =>
      `${amount} por cobrar en ${invoices === 1 ? "1 factura" : `${invoices} facturas`}`,
    nothingOwed: "No hay nada por cobrar.",
    overdue: (amount) => `${amount} vencido`,
    drafts: (n) =>
      n === 0
        ? "No hay borradores pendientes."
        : n === 1
          ? "1 borrador pendiente de emitir"
          : `${n} borradores pendientes de emitir`,
    notInvoiced: (n) =>
      n === 0
        ? "Todas las obras terminadas tienen factura."
        : n === 1
          ? "1 obra terminada no tiene factura"
          : `${n} obras terminadas no tienen factura`,
    offline:
      "Hoy necesita conexión. No se muestra nada hasta que este teléfono llegue a la oficina.",
  },
  fallback: {
    notFoundCode: "Error 404",
    notFoundTitle: "Esta pantalla no está aquí",
    notFoundBody:
      "Puede que el enlace sea antiguo o que la pantalla se haya movido. No se cambió nada en este teléfono.",
    errorCode: "Algo salió mal",
    errorTitle: "No se pudo mostrar esta pantalla",
    errorBody:
      "No se perdió nada en este teléfono: tus horas se guardan y se envían como siempre. Inténtalo de nuevo.",
    goToToday: "Ir a Hoy",
    tryAgain: "Intentar de nuevo",
    reference: "Referencia",
  },
  me: {
    title: "Yo",
    language: "Idioma",
    english: "English",
    spanish: "Español",
    signOut: "Cerrar sesión",
    unsentKept: (count) =>
      count === 1
        ? "1 registro no se ha enviado. Se queda en este teléfono y se envía cuando inicies sesión de nuevo."
        : `${count} registros no se han enviado. Se quedan en este teléfono y se envían cuando inicies sesión de nuevo.`,
    name: "Tu nombre",
    signInHow: "Cómo inicias sesión",
    number: "Número",
    email: "Correo",
    byOffice: "La oficina cambia tu nombre, tu número y tu correo.",
    byOfficeNumber: "La oficina cambia tu nombre y tu número.",
    signInBySupport:
      "Inicias sesión con esto. Pide al soporte de TRADER que lo cambie: support@jpteq.app",
    notLoaded:
      "No se pudieron cargar tus datos: este teléfono no llegó a la oficina. Conéctate e inténtalo de nuevo.",
    save: "Guardar",
    saved: "Guardado.",
    saveFailed:
      "No pudimos saber si eso se hizo. Revisa tu conexión e inténtalo de nuevo: es seguro.",
    build: (build) => `Versión ${build}`,
    testReportSent: "Informe de prueba enviado.",
  },
};
