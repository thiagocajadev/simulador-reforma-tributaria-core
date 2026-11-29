// Every external link the site shows, with the day it was opened and checked: the single list the
// pages and the calculation memory read, so no page carries a link of its own. A link enters only
// after it was opened and its content matched its label (docs/design.md, Sources).

import { REFORM_STATUS_CHECKED_ON } from "./reform.status.ts";

type OfficialSourceId =
  | "lc214"
  | "lc123"
  | "lc116"
  | "cgsn140"
  | "cgsn190"
  | "cgsn196"
  | "ec132"
  | "receitaReformProgram"
  | "receitaServicesPortal"
  | "regularRegimeCalculator"
  | "simplesCalculator"
  | "danfseGenerator"
  | "openSourceAnnouncement"
  | "nfsePortal"
  | "nfeTaxReformNote"
  | "nfeDanfeNote"
  | "nfeDanfeManual"
  | "nfeSchemaPackage"
  | "cfopTable"
  | "nfseTechnicalDocs"
  | "nfseDanfseNote"
  | "officialCalculatorData"
  | "openDataScripts"
  | "openDataMigrations"
  | "simplesPortal"
  | "sefazRsValidator"
  | "mp1399"
  | "mp1399Procedure"
  | "cbsSenateDeadline"
  | "tcuCbsReferenceRate"
  | "cbsRegulation"
  | "ibsRegulation"
  | "splitPaymentSimulator"
  | "regularRegimeApiDocs"
  | "simplesApiDocs"
  | "splitPaymentApiDocs";

interface OfficialSource {
  label: string;
  publisher: string;
  url: string;
  checkedOn: string;
}

const CHECKED_ON = "2026-11-21";
const NFE_CHECKED_ON = "2026-11-22";
// why: rechecked on 2026-11-29: the NFS-e RTC page, NT 2025.002 v1.53, which the developer
// downloaded from the NF-e portal (the portal refuses automated requests), and the Sefaz-RS
// validator, which took the simulated notes (docs/nfe.md, Validation).
const RECHECKED_ON = "2026-11-29";

const OFFICIAL_SOURCES: Record<OfficialSourceId, OfficialSource> = {
  lc214: {
    label: "Lei Complementar nº 214/2025, texto compilado",
    publisher: "Planalto",
    url: "https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214compilado.htm",
    checkedOn: CHECKED_ON,
  },
  lc123: {
    label: "Lei Complementar nº 123/2006, o Simples Nacional, texto compilado",
    publisher: "Planalto",
    url: "https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  lc116: {
    label: "Lei Complementar nº 116/2003, a lei do ISS",
    publisher: "Planalto",
    url: "https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp116.htm",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  cgsn140: {
    label: "Resolução CGSN nº 140/2018, a regulamentação do Simples Nacional",
    publisher: "Receita Federal, Normas",
    url: "https://normas.receita.fazenda.gov.br/sijut2consulta/link.action?idAto=92278",
    checkedOn: RECHECKED_ON,
  },
  cgsn190: {
    label: "Resolução CGSN nº 190/2026, o Simples Nacional na transição da reforma",
    publisher: "Receita Federal, Normas",
    url: "https://normas.receita.fazenda.gov.br/sijut2consulta/link.action?idAto=152832",
    checkedOn: RECHECKED_ON,
  },
  cgsn196: {
    label: "Resolução CGSN nº 196/2026, os anexos do Simples de 2027 com CBS e IBS",
    publisher: "Receita Federal, Normas",
    url: "https://normas.receita.fazenda.gov.br/sijut2consulta/link.action?idAto=154694",
    checkedOn: RECHECKED_ON,
  },
  ec132: {
    label: "Emenda Constitucional nº 132/2023",
    publisher: "Planalto",
    url: "https://www.planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc132.htm",
    checkedOn: CHECKED_ON,
  },
  receitaReformProgram: {
    label: "Programa da Reforma Tributária do Consumo",
    publisher: "Receita Federal",
    url: "https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/reforma-tributaria-do-consumo",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  receitaServicesPortal: {
    label: "Portal de Serviços Digitais da Reforma, onde fica a calculadora oficial",
    publisher: "Receita Federal",
    url: "https://consumo.tributos.gov.br/",
    checkedOn: CHECKED_ON,
  },
  regularRegimeCalculator: {
    label: "Calculadora do regime regular (código aberto)",
    publisher: "Receita Federal no GitHub",
    url: "https://github.com/ReceitaFederal/calculadora-rtc-regime-regular",
    checkedOn: CHECKED_ON,
  },
  simplesCalculator: {
    label: "Calculadora do Simples Nacional (código aberto)",
    publisher: "Receita Federal no GitHub",
    url: "https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional",
    checkedOn: CHECKED_ON,
  },
  danfseGenerator: {
    label: "Gerador do DANFSe (código aberto)",
    publisher: "Receita Federal no GitHub",
    url: "https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse",
    checkedOn: CHECKED_ON,
  },
  openSourceAnnouncement: {
    label: "Receita abre o código-fonte da calculadora de tributos",
    publisher: "Agência Gov, 16/11/2026",
    url: "https://agenciagov.ebc.com.br/noticias/202611/receita-federal-publica-primeiro-codigo-fonte-aberto-no-github-e-amplia-transparencia-da-reforma-tributaria-1",
    checkedOn: CHECKED_ON,
  },
  nfsePortal: {
    label: "Portal da Nota Fiscal de Serviço eletrônica",
    publisher: "Governo Federal",
    url: "https://www.gov.br/nfse/pt-br",
    checkedOn: CHECKED_ON,
  },
  nfeTaxReformNote: {
    label: "Nota Técnica 2025.002 v1.53, o leiaute da NF-e com IBS, CBS e IS",
    publisher: "Portal Nacional da NF-e",
    url: "https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=BMcHSMEoepU=",
    checkedOn: RECHECKED_ON,
  },
  nfeDanfeNote: {
    label: "Nota Técnica 2026.010 v1.00, o DANFE da Reforma Tributária",
    publisher: "Portal Nacional da NF-e",
    url: "https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=ugn4MYF5PLg=",
    checkedOn: NFE_CHECKED_ON,
  },
  nfeDanfeManual: {
    label: "Manual do DANFE e do código de barras (MOC 7.0, Anexo II)",
    publisher: "Portal Nacional da NF-e",
    url: "https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=f%20NhsSn3/5M=",
    checkedOn: NFE_CHECKED_ON,
  },
  nfeSchemaPackage: {
    label: "Esquemas XML da NF-e, Pacote de Liberação nº 010h v1.03, com que o site valida a nota",
    publisher: "Portal Nacional da NF-e",
    url: "https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=BMPFMBoln3w=",
    checkedOn: NFE_CHECKED_ON,
  },
  cfopTable: {
    label: "Tabela de CFOP vigente (Convênio SINIEF s/nº de 1970)",
    publisher: "Confaz",
    url: "https://www.confaz.fazenda.gov.br/legislacao/ajustes/sinief/copy_of_cfop_cvsn_70_nova",
    checkedOn: NFE_CHECKED_ON,
  },
  nfseTechnicalDocs: {
    label:
      "Documentação técnica da NFS-e na Reforma Tributária: notas técnicas, leiautes e indicadores",
    publisher: "Portal da NFS-e",
    url: "https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc",
    checkedOn: RECHECKED_ON,
  },
  nfseDanfseNote: {
    label: "Nota Técnica SE/CGNFS-e nº 008 v1.02, o leiaute do DANFSe",
    publisher: "Portal da NFS-e",
    url: "https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc/nt-008-se-cgnfse-danfse-20260714-v1-02.pdf",
    checkedOn: NFE_CHECKED_ON,
  },
  officialCalculatorData: {
    label:
      "Dados da calculadora oficial: classificações tributárias, alíquotas, fundamentações legais, NCM e NBS",
    publisher: "Receita Federal",
    url: "https://consumo.tributos.gov.br/servico/calcular-tributos-consumo/calculadora",
    checkedOn: NFE_CHECKED_ON,
  },
  openDataScripts: {
    label: "Scripts SQL dos dados abertos, na calculadora do regime regular",
    publisher: "Receita Federal no GitHub",
    url: "https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/tree/main/flyway/sql",
    checkedOn: NFE_CHECKED_ON,
  },
  openDataMigrations: {
    label:
      "Os scripts de cada versão dos dados abertos (V0002 em diante), na calculadora do regime regular",
    publisher: "Receita Federal no GitHub",
    url: "https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/tree/main/flyway/sql/manutencao",
    checkedOn: RECHECKED_ON,
  },
  simplesPortal: {
    label: "Portal do Simples Nacional, com o PGDAS-D",
    publisher: "Receita Federal",
    url: "https://www8.receita.fazenda.gov.br/SimplesNacional/",
    checkedOn: RECHECKED_ON,
  },
  sefazRsValidator: {
    label: "Validador de Mensagens do Projeto NF-e",
    publisher: "Sefaz-RS",
    url: "https://www.sefaz.rs.gov.br/NFE/NFE-VAL.aspx",
    checkedOn: RECHECKED_ON,
  },
  mp1399: {
    label: "Medida Provisória nº 1.399/2026, as alíquotas do Imposto Seletivo para 2027",
    publisher: "Planalto",
    url: "https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/mpv/mpv1399.htm",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  mp1399Procedure: {
    label: "Tramitação da Medida Provisória nº 1.399/2026",
    publisher: "Congresso Nacional",
    url: "https://www.congressonacional.leg.br/pt_BR/materias/medidas-provisorias/-/mpv/176208",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  cbsSenateDeadline: {
    label: "O prazo do Senado para fixar a alíquota de referência da CBS",
    publisher: "Agência Senado, 26/11/2026",
    url: "https://www12.senado.leg.br/noticias/materias/2026/11/26/ifi-entrega-estudo-sobre-aliquota-da-cbs-para-eduardo-braga",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  tcuCbsReferenceRate: {
    label: "Alíquota de referência da CBS para 2027, calculada pelo TCU",
    publisher: "Tribunal de Contas da União",
    url: "https://portal.tcu.gov.br/imprensa/noticias/tcu-calcula-aliquota-de-referencia-de-113-para-novo-tributo-sobre-consumo",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  cbsRegulation: {
    label: "Decreto nº 12.955/2026, o regulamento da CBS, com o split payment",
    publisher: "Planalto",
    url: "https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d12955.htm",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  ibsRegulation: {
    label: "Resolução CGIBS nº 6/2026, o regulamento do IBS, com o split payment",
    publisher: "Comitê Gestor do IBS",
    url: "https://www.cgibs.gov.br/upload/arquivos/202604/30084927-res-cgibs-n-6-30-abr-2026-regulamenta-o-ibs.pdf",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  splitPaymentSimulator: {
    label: "Simulador de Split Payment Simplificado, em versão beta, com dados fictícios",
    publisher: "Receita Federal",
    url: "https://consumo.tributos.gov.br/servico/calcular-tributos-consumo/calculadora/simplificado",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  regularRegimeApiDocs: {
    label: "API da calculadora oficial do regime regular, documentada no Swagger",
    publisher: "Receita Federal",
    url: "https://consumo.tributos.gov.br/servico/calcular-tributos-consumo/api/swagger-ui/index.html",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  simplesApiDocs: {
    label: "API da calculadora oficial do Simples Nacional, documentada no Swagger",
    publisher: "Receita Federal",
    url: "https://consumo.tributos.gov.br/servico/calcular-tributos-consumo/api-simples-nacional/swagger-ui/index.html",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
  splitPaymentApiDocs: {
    label: "API do Simulador de Split Payment Simplificado, documentada no Swagger (beta)",
    publisher: "Receita Federal",
    url: "https://consumo.tributos.gov.br/servico/calcular-tributos-consumo/api-split/swagger-ui/index.html",
    checkedOn: REFORM_STATUS_CHECKED_ON,
  },
};

function readOfficialSource(id: OfficialSourceId) {
  const source = OFFICIAL_SOURCES[id];
  return source;
}

export type { OfficialSource, OfficialSourceId };
export { OFFICIAL_SOURCES, readOfficialSource };
