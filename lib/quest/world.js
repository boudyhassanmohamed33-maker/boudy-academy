// BoUdy Quest: the academy world's id (the course worlds use the course's id) and the ?w= value in links.
export const ACADEMY = '00000000-0000-0000-0000-000000000000';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isWorld = (v) => typeof v === 'string' && UUID.test(v);
export const worldOf = (w) => (w && w !== 'academy' && isWorld(w) ? w : ACADEMY);
export const worldParam = (id) => (!id || id === ACADEMY ? 'academy' : id);
