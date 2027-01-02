import { createElement } from "react";

export const CATEGORY_ICON_IDS = [
  "utensils",
  "coffee",
  "cart",
  "car",
  "bus",
  "fuel",
  "home",
  "bolt",
  "wifi",
  "heart",
  "pill",
  "dumbbell",
  "bag",
  "shirt",
  "film",
  "music",
  "gamepad",
  "book",
  "graduation",
  "plane",
  "paw",
  "gift",
  "baby",
  "wrench",
  "phone",
  "laptop",
  "briefcase",
  "bank",
  "receipt",
  "tag",
] as const;

export type CategoryIconId = (typeof CATEGORY_ICON_IDS)[number];

export const CATEGORY_ICON_GROUPS: readonly {
  readonly label: string;
  readonly icons: readonly CategoryIconId[];
}[] = [
  {
    label: "Alimentação & Compras",
    icons: ["utensils", "coffee", "cart", "bag", "shirt", "gift"],
  },
  {
    label: "Transporte & Casa",
    icons: ["car", "bus", "fuel", "home", "bolt", "wifi"],
  },
  {
    label: "Saúde & Bem-estar",
    icons: ["heart", "pill", "dumbbell", "paw", "baby"],
  },
  {
    label: "Lazer & Estudos",
    icons: ["film", "music", "gamepad", "book", "graduation", "plane"],
  },
  {
    label: "Serviços & Finanças",
    icons: ["wrench", "phone", "laptop", "briefcase", "bank", "receipt", "tag"],
  },
];

const allowedIcons = new Set<string>(CATEGORY_ICON_IDS);

const labels: Record<CategoryIconId, string> = {
  utensils: "Alimentação",
  coffee: "Café e padaria",
  cart: "Mercado",
  car: "Carro e transporte",
  bus: "Transporte público",
  fuel: "Combustível",
  home: "Casa e moradia",
  bolt: "Energia e utilidades",
  wifi: "Internet",
  heart: "Saúde",
  pill: "Farmácia",
  dumbbell: "Academia e esportes",
  bag: "Compras",
  shirt: "Roupas e calçados",
  film: "Cinema e lazer",
  music: "Música",
  gamepad: "Jogos e hobby",
  book: "Livros e papelaria",
  graduation: "Educação",
  plane: "Viagem",
  paw: "Pets",
  gift: "Presentes e festas",
  baby: "Crianças e bebê",
  wrench: "Manutenção e serviços",
  phone: "Celular",
  laptop: "Tecnologia",
  briefcase: "Trabalho",
  bank: "Finanças e bancos",
  receipt: "Contas e boletos",
  tag: "Etiqueta geral",
};

const paths: Record<CategoryIconId, string> = {
  utensils:
    "M7 3v7a2 2 0 0 0 2 2v9M5 3v4a2 2 0 0 0 2 2m4-6v4a2 2 0 0 1-2 2M17 3v18m0-18c2 1.5 2.5 5 2 9h-2",
  coffee:
    "M4 11h12v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zm12 1h2a2 2 0 0 1 0 4h-2M7 4c0 1.5 1 1.5 1 3m4-3c0 1.5 1 1.5 1 3",
  cart:
    "M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 8H6.2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  car:
    "M5 13l1.5-5A2 2 0 0 1 8.4 6.5h7.2a2 2 0 0 1 1.9 1.5L19 13m-15 0h16v4a1 1 0 0 1-1 1h-1v1a1 1 0 0 1-2 0v-1H8v1a1 1 0 0 1-2 0v-1H5a1 1 0 0 1-1-1zm3 2.5h.01M17 15.5h.01",
  bus:
    "M5 6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zm0 6h14M8 18v2m8-2v2M8.5 15h.01M15.5 15h.01",
  fuel:
    "M4 20h10M6 20V5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v15M6 10h7m0 2h2a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0v-6l-2-2m2 2h-1.5",
  home: "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9",
  bolt: "M13 2 4 14h7l-1 8 10-12h-7z",
  wifi: "M3 9a14 14 0 0 1 18 0M6 12.5a9.5 9.5 0 0 1 12 0M9 16a5 5 0 0 1 6 0m-3 3h.01",
  heart: "M12 20.5 4.5 13A4.8 4.8 0 0 1 11.3 6.2L12 7l.7-.8A4.8 4.8 0 0 1 19.5 13z",
  pill:
    "m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7zm-2-12 7 7",
  dumbbell: "M6.5 7v10m11-10v10M4 9v6m16-6v6M6.5 12h11M2 10.5v3m20-3v3",
  bag: "M6 8h12l1 12H5zm3 0V6a3 3 0 0 1 6 0v2",
  shirt:
    "M8 4h8l4 3-2 3.5-2.5-1V20h-7V9.5L6 10.5 4 7zm1.5 0a2.5 2.5 0 0 0 5 0",
  film: "M4 5h16v14H4zm4 0v14m8-14v14M4 9h4m8 0h4M4 15h4m8 0h4",
  music:
    "M9 18V6l11-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zm11-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  gamepad:
    "M6 9h12a4 4 0 0 1 3.9 4.8l-.6 3a2.5 2.5 0 0 1-4.2 1.2L15 16H9l-2.1 2a2.5 2.5 0 0 1-4.2-1.2l-.6-3A4 4 0 0 1 6 9zm2 2v3m-1.5-1.5h3m5.5-.5h.01m2 1.5h.01",
  book:
    "M12 6.5C10.2 5.2 7.5 4.8 4 5v13c3.5-.2 6.2.2 8 1.5 1.8-1.3 4.5-1.7 8-1.5V5c-3.5-.2-6.2.2-8 1.5zm0 0v13",
  graduation:
    "M2 9.5 12 5l10 4.5-10 4.5zm4 2.2v4.8c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-4.8m4-2.2v5.5",
  plane:
    "M21 16v-2l-8-5V4.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z",
  paw:
    "M7 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm-7-3a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm4 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm-2 4c-2.8 0-5 2.4-5 4.5 0 1.4 1.1 2.5 2.5 2.5 1 0 1.8-.4 2.5-.4s1.5.4 2.5.4c1.4 0 2.5-1.1 2.5-2.5 0-2.1-2.2-4.5-5-4.5z",
  gift:
    "M4 9h16v4H4zm2 4v7h12v-7m-6-4v11m0-11H8.5a2 2 0 1 1 0-4C10.5 5 12 9 12 9zm0 0h3.5a2 2 0 1 0 0-4C13.5 5 12 9 12 9z",
  baby:
    "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 0c0 2 1.5 2.5 2.5 2m-5 6h.01m4.99 0h.01M9.5 15a3.5 3.5 0 0 0 5 0",
  wrench:
    "M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.3 5.3a1.5 1.5 0 0 0 2.1 2.1l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.1-2.1z",
  phone:
    "M7 3h10a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 17 21H7a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 7 3zm5 14.5h.01",
  laptop: "M5 6h14a1 1 0 0 1 1 1v9H4V7a1 1 0 0 1 1-1zm-3 12h20",
  briefcase:
    "M4 8h16a1 1 0 0 1 1 1v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a1 1 0 0 1 1-1zm5 0V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18",
  bank: "M3 10h18M5 10v8m4-8v8m6-8v8m4-8v8M3 18h18M12 4 3 9v1h18V9z",
  receipt: "M6 3l3 2 3-2 3 2 3-2v18l-3-2-3 2-3-2-3 2zm3 6h6m-6 4h6",
  tag: "M4 4h7l9 9-7 7-9-9zm4.5 4.5h.01",
};

const fallbackRules: readonly (readonly [CategoryIconId, readonly string[]])[] = [
  ["coffee", ["cafe", "padaria", "cafeteria", "confeitaria", "doceria", "sorvete"]],
  ["cart", ["mercado", "supermercado", "feira", "hortifruti", "acougue", "mercearia", "atacado"]],
  ["utensils", ["restaurante", "alimentacao", "comida", "almoco", "jantar", "lanche", "delivery", "ifood", "pizza", "bar"]],
  ["fuel", ["combustivel", "gasolina", "etanol", "alcool", "diesel", "posto"]],
  ["bus", ["onibus", "metro", "trem", "passagem", "bilhete", "transporte publico"]],
  ["car", ["transporte", "uber", "taxi", "carro", "estacionamento", "pedagio", "veiculo", "moto", "99"]],
  ["pill", ["farmacia", "remedio", "medicamento", "drogaria"]],
  ["dumbbell", ["academia", "esporte", "pilates", "natacao", "corrida", "treino", "fitness", "crossfit"]],
  ["heart", ["saude", "medico", "consulta", "exame", "dentista", "terapia", "psicologo", "hospital", "clinica", "plano de saude"]],
  ["wifi", ["internet", "fibra", "banda larga", "wi-fi", "wifi"]],
  ["bolt", ["energia", "luz", "agua", "gas", "utilidades", "eletricidade"]],
  ["home", ["casa", "moradia", "aluguel", "condominio", "moveis", "decoracao", "lar", "apartamento"]],
  ["shirt", ["roupa", "vestuario", "calcado", "tenis", "sapato", "moda", "lavanderia"]],
  ["paw", ["pet", "cachorro", "gato", "veterinario", "racao", "petshop", "animal"]],
  ["baby", ["filho", "crianca", "bebe", "fralda", "brinquedo", "creche"]],
  ["graduation", ["educacao", "curso", "faculdade", "escola", "estudo", "idioma", "ingles", "pos", "mensalidade"]],
  ["book", ["livro", "leitura", "papelaria", "revista", "livraria"]],
  ["plane", ["viagem", "hotel", "hospedagem", "aereo", "passagem aerea", "ferias", "turismo"]],
  ["gamepad", ["jogo", "game", "console", "steam", "playstation", "xbox", "nintendo", "hobby"]],
  ["music", ["musica", "spotify", "show", "instrumento", "audio", "disco"]],
  ["film", ["lazer", "cinema", "streaming", "netflix", "teatro", "evento", "entretenimento", "diversao"]],
  ["gift", ["presente", "aniversario", "doacao", "festa", "casamento", "mesada", "premio"]],
  ["wrench", ["manutencao", "conserto", "oficina", "reforma", "ferramenta", "servico"]],
  ["phone", ["celular", "telefone", "recarga", "chip"]],
  ["laptop", ["tecnologia", "informatica", "eletronico", "software", "assinatura", "nuvem", "computador"]],
  ["briefcase", ["trabalho", "escritorio", "profissional", "negocio", "empresa", "salario", "freela", "freelance", "renda", "pagamento", "pro labore", "pro-labore", "bonus", "comissao"]],
  ["bank", ["financa", "imposto", "taxa", "banco", "investimento", "seguro", "tarifa", "juros", "cartao", "reembolso", "estorno", "dividendo", "rendimento", "transferencia"]],
  ["bag", ["compra", "loja", "shopping", "acessorio", "beleza", "cosmetico", "perfume"]],
  ["receipt", ["conta", "boleto", "despesa", "fatura", "outro"]],
];

function normalizeText(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function normalizeCategoryIcon(
  icon: string | null | undefined,
): CategoryIconId | null {
  if (typeof icon !== "string") return null;
  const clean = icon.trim().toLowerCase();
  return allowedIcons.has(clean) ? (clean as CategoryIconId) : null;
}

export function categoryIconLabel(id: string): string {
  const normalized = normalizeCategoryIcon(id) ?? "tag";
  return labels[normalized];
}

function matchesKeyword(normalized: string, keyword: string): boolean {
  let index = normalized.indexOf(keyword);
  while (index >= 0) {
    if (index === 0 || !/[a-z0-9]/.test(normalized[index - 1])) return true;
    index = normalized.indexOf(keyword, index + 1);
  }
  return false;
}

export function fallbackCategoryIcon(
  categoryName: string | null | undefined,
): CategoryIconId {
  if (!categoryName || !categoryName.trim()) return "tag";
  const normalized = normalizeText(categoryName);
  for (const [icon, keywords] of fallbackRules) {
    for (const keyword of keywords) {
      if (matchesKeyword(normalized, keyword)) return icon;
    }
  }
  return "tag";
}

export function resolveCategoryIcon(
  category: string,
  categoryIcons?: Record<string, string> | null,
): CategoryIconId {
  const stored = categoryIcons?.[category];
  return normalizeCategoryIcon(stored) ?? fallbackCategoryIcon(category);
}

export function CategoryIcon({
  icon,
  size = 18,
  className,
}: {
  icon: string;
  size?: number;
  className?: string;
}) {
  const id = normalizeCategoryIcon(icon) ?? "tag";
  return createElement(
    "svg",
    {
      "aria-hidden": "true",
      "data-icon": id,
      className,
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.75,
      strokeLinecap: "round",
      strokeLinejoin: "round",
    },
    createElement("path", { d: paths[id] }),
  );
}
