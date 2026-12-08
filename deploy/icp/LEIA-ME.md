# Certificado e-CNPJ A1 (ICP-Brasil)

O certificado **não fica nesta pasta nem no projeto**. Ela só guarda estas instruções.

## Onde fica

- Servidor: `ponto-cfo` (192.168.161.50).
- Arquivo: `/etc/ponto-cfo/icp/eCNPJ_CFO_val_04-12-2027.pfx`, dono `root`, permissão `600`
  (pasta `700`). O backend roda como root no container e o lê em `/run/secrets/icp` (somente leitura).
- `.env` da raiz: apenas `ICP_A1_PFX_PATH` (caminho dentro do container) e `ICP_A1_PFX_PASSPHRASE`
  (a senha, entre aspas simples). Nunca o conteúdo do certificado.

## Regras

- Não copiar o arquivo para máquina local, homologação ou repositório; enviar direto ao servidor e
  apagar cópias de trânsito.
- `.env` e `deploy/icp/*` estão no `.gitignore`.
- Qualquer suspeita de exposição da chave: avisar o responsável (GERTI) e revogar o certificado.

## Depois de instalar

```
docker compose up -d backend
```

Configurações → Instituição mostra a validade e o titular. AFD/AEJ saem com o `.p7s` e os PDFs do
Espelho de Ponto recebem o selo institucional (PAdES).
