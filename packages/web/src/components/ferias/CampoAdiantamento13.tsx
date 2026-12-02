import React from "react";

/**
 * Campo "13º adiantado?" (Sim/Não, padrão Não) de um período de férias, para ficar ao lado das
 * datas. Desabilitado, com o motivo na dica, quando o período não pode receber o adiantamento.
 */
export function CampoAdiantamento13({
  marcado,
  motivo,
  onChange,
  estiloRotulo,
  estiloCampo,
  semRotulo = false
}: {
  marcado: boolean;
  /** Por que o período não pode ser marcado (null = pode). */
  motivo: string | null;
  onChange: (marcado: boolean) => void;
  estiloRotulo?: React.CSSProperties;
  estiloCampo?: React.CSSProperties;
  /** Linhas sem rótulos de coluna: o campo vai só com a dica e o rótulo acessível. */
  semRotulo?: boolean;
}) {
  return (
    <div title={motivo ?? "Adiantar a 1ª parcela do 13º salário neste período"}>
      {!semRotulo && <label style={estiloRotulo}>13º adiantado?</label>}
      <select
        aria-label="Adiantar a 1ª parcela do 13º neste período"
        style={{ ...estiloCampo, width: 84, opacity: motivo ? 0.6 : 1 }}
        value={marcado && !motivo ? "sim" : "nao"}
        disabled={!!motivo}
        onChange={(e) => onChange(e.target.value === "sim")}
      >
        <option value="nao">Não</option>
        <option value="sim">Sim</option>
      </select>
    </div>
  );
}
