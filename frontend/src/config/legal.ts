// Las cuatro políticas legales se identifican por la fecha desde la que rigen, como día del
// calendario en Colombia (RF-003, RN-028 y RN-029). El registro guarda esta fecha junto con el
// momento en que cada persona aceptó los textos, así que se cambia aquí y en ningún otro lugar,
// y también en backend/app/core/legal.py. Un cambio que altere derechos u obligaciones lleva una
// fecha nueva. La página la muestra como fecha, nunca como un número de versión.
export const LEGAL_VERSION = "2026-11-27";
export const LEGAL_EFFECTIVE_DATE = LEGAL_VERSION;

// Aviso de datos que acepta el cliente de un despacho al entrar al portal (ADR-065), con su texto
// en pages/ClientPortalPage.tsx. Si el texto cambia, la fecha cambia aquí y en
// backend/app/core/legal.py, y el cliente lo acepta de nuevo en su siguiente visita.
export const PORTAL_NOTICE_VERSION = "2026-11-29";

// Responsable del tratamiento y proveedor del servicio. El Decreto 1377 de 2013 (art. 13,
// compilado en el Decreto 1074 de 2015) exige publicar nombre, domicilio, dirección, correo y
// teléfono, y la Ley 1480 de 2011 (art. 50, literal a) agrega el NIT y la dirección de
// notificación judicial de quien vende por medios electrónicos. Los datos tributarios son los
// del RUT: persona natural no responsable de IVA (responsabilidad 49).
export const DATA_CONTROLLER = {
  name: "Juan Diego Acevedo Calderón",
  nit: "1214744661-9",
  city: "Bello, Antioquia",
  address: "Avenida 40 # 62-56, Bello, Antioquia, Colombia",
  phone: "+57 311 782 0789",
  phoneHref: "tel:+573117820789",
  taxStatus: "Persona natural no responsable de IVA",
} as const;

// Autoridad de protección al consumidor. La Ley 1480 de 2011 (art. 50, parágrafo) exige un
// enlace visible a su página en el sitio donde se vende.
export const CONSUMER_AUTHORITY = {
  name: "Superintendencia de Industria y Comercio",
  url: "https://www.sic.gov.co",
} as const;
