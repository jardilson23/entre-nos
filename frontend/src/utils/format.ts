const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const money = (v: string | number | null | undefined) => brl.format(Number(v ?? 0));
export const num = (v: string | number | null | undefined) => Number(v ?? 0);

export const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
export const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
export const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const shortMonth = (ym: string) =>
  new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
export const dateBR = (iso: string | null | undefined) => (iso ? iso.split("-").reverse().join("/") : "—");
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const joinNames = (names: string[]) =>
  names.length <= 1 ? names[0] ?? "" : names.slice(0, -1).join(", ") + " e " + names[names.length - 1];

/** "1.234,50" | "1234.5" -> "1234.50" (string decimal para a API) */
export const toDecimal = (v: string) => {
  const s = v.trim().replace(/\s/g, "");
  const norm = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  return Number(norm).toFixed(2);
};
export const validMoney = (v: string) => /^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(v.trim()) && Number(toDecimal(v)) > 0;
