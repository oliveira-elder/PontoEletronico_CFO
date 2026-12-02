import type { CSSProperties } from "react";
import {
  fmtDataBrLactante,
  lactanteTocaPeriodo,
  ROTULO_LACTANTE,
  type VigenciaLactante
} from "../utils/lactante";

/**
 * Badge superior dos históricos (funcionário e auditoria): funcionária com o benefício da
 * lactante (CLT art. 396) vigente no mês exibido. Sem ícone (texto igual ao do espelho).
 */
export function BadgeLactante({
  vigencia,
  mes,
  ano,
  style
}: {
  vigencia: VigenciaLactante | null | undefined;
  mes: number;
  ano: number;
  style?: CSSProperties;
}) {
  const de = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const ate = `${ano}-${String(mes).padStart(2, "0")}-${String(new Date(ano, mes, 0).getDate()).padStart(2, "0")}`;
  if (!vigencia || !lactanteTocaPeriodo(vigencia, de, ate)) return null;
  return (
    <span
      className="badge badge-amber"
      style={style}
      title={`Lactante: ${vigencia.minutosDia} min/dia perdoados na jornada, de ${fmtDataBrLactante(vigencia.inicio)} a ${fmtDataBrLactante(vigencia.fim)}`}
    >
      Lactante · {ROTULO_LACTANTE} · até {fmtDataBrLactante(vigencia.fim)}
    </span>
  );
}
