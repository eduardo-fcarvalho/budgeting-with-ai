package com.eduardo.budgeting;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Set;

final class CategoryIcons {
    static final String DEFAULT_ICON = "tag";

    static final List<String> CATALOG = List.of(
            "utensils", "coffee", "cart", "car", "bus", "fuel", "home", "bolt",
            "wifi", "heart", "pill", "dumbbell", "bag", "shirt", "film", "music",
            "gamepad", "book", "graduation", "plane", "paw", "gift", "baby",
            "wrench", "phone", "laptop", "briefcase", "bank", "receipt", "tag"
    );

    private static final Set<String> ALLOWED = Set.copyOf(CATALOG);

    private record Rule(String icon, String... keywords) {}

    private static final List<Rule> FALLBACK_RULES = List.of(
            new Rule("coffee", "cafe", "padaria", "cafeteria", "confeitaria", "doceria", "sorvete"),
            new Rule("cart", "mercado", "supermercado", "feira", "hortifruti", "acougue", "mercearia", "atacado"),
            new Rule("utensils", "restaurante", "alimentacao", "comida", "almoco", "jantar", "lanche", "delivery", "ifood", "pizza", "bar"),
            new Rule("fuel", "combustivel", "gasolina", "etanol", "alcool", "diesel", "posto"),
            new Rule("bus", "onibus", "metro", "trem", "passagem", "bilhete", "transporte publico"),
            new Rule("car", "transporte", "uber", "taxi", "carro", "estacionamento", "pedagio", "veiculo", "moto", "99"),
            new Rule("pill", "farmacia", "remedio", "medicamento", "drogaria"),
            new Rule("dumbbell", "academia", "esporte", "pilates", "natacao", "corrida", "treino", "fitness", "crossfit"),
            new Rule("heart", "saude", "medico", "consulta", "exame", "dentista", "terapia", "psicologo", "hospital", "clinica", "plano de saude"),
            new Rule("wifi", "internet", "fibra", "banda larga", "wi-fi", "wifi"),
            new Rule("bolt", "energia", "luz", "agua", "gas", "utilidades", "eletricidade"),
            new Rule("home", "casa", "moradia", "aluguel", "condominio", "moveis", "decoracao", "lar", "apartamento"),
            new Rule("shirt", "roupa", "vestuario", "calcado", "tenis", "sapato", "moda", "lavanderia"),
            new Rule("paw", "pet", "cachorro", "gato", "veterinario", "racao", "petshop", "animal"),
            new Rule("baby", "filho", "crianca", "bebe", "fralda", "brinquedo", "creche"),
            new Rule("graduation", "educacao", "curso", "faculdade", "escola", "estudo", "idioma", "ingles", "pos", "mensalidade"),
            new Rule("book", "livro", "leitura", "papelaria", "revista", "livraria"),
            new Rule("plane", "viagem", "hotel", "hospedagem", "aereo", "passagem aerea", "ferias", "turismo"),
            new Rule("gamepad", "jogo", "game", "console", "steam", "playstation", "xbox", "nintendo", "hobby"),
            new Rule("music", "musica", "spotify", "show", "instrumento", "audio", "disco"),
            new Rule("film", "lazer", "cinema", "streaming", "netflix", "teatro", "evento", "entretenimento", "diversao"),
            new Rule("gift", "presente", "aniversario", "doacao", "festa", "casamento", "mesada", "premio"),
            new Rule("wrench", "manutencao", "conserto", "oficina", "reforma", "ferramenta", "servico"),
            new Rule("phone", "celular", "telefone", "recarga", "chip"),
            new Rule("laptop", "tecnologia", "informatica", "eletronico", "software", "assinatura", "nuvem", "computador"),
            new Rule("briefcase", "trabalho", "escritorio", "profissional", "negocio", "empresa",
                    "salario", "freela", "freelance", "renda", "pagamento", "pro labore", "pro-labore", "bonus", "comissao"),
            new Rule("bank", "financa", "imposto", "taxa", "banco", "investimento", "seguro", "tarifa", "juros", "cartao",
                    "reembolso", "estorno", "dividendo", "rendimento", "transferencia"),
            new Rule("bag", "compra", "loja", "shopping", "acessorio", "beleza", "cosmetico", "perfume"),
            new Rule("receipt", "conta", "boleto", "despesa", "fatura", "outro")
    );

    private CategoryIcons() {}

    static boolean isValid(String icon) {
        return icon != null && ALLOWED.contains(icon.strip().toLowerCase(Locale.ROOT));
    }

    static String normalize(String icon) {
        if (icon == null) return null;
        String clean = icon.strip().toLowerCase(Locale.ROOT);
        return ALLOWED.contains(clean) ? clean : null;
    }

    static String resolve(String categoryName, String storedIcon) {
        String normalized = normalize(storedIcon);
        return normalized != null ? normalized : fallback(categoryName);
    }

    static String fallback(String categoryName) {
        if (categoryName == null || categoryName.isBlank()) return DEFAULT_ICON;
        String normalized = normalizeText(categoryName);
        for (Rule rule : FALLBACK_RULES) {
            for (String keyword : rule.keywords()) {
                if (matchesKeyword(normalized, keyword)) {
                    return rule.icon();
                }
            }
        }
        return DEFAULT_ICON;
    }

    private static boolean matchesKeyword(String normalized, String keyword) {
        int index = normalized.indexOf(keyword);
        while (index >= 0) {
            if (index == 0 || !Character.isLetterOrDigit(normalized.charAt(index - 1))) {
                return true;
            }
            index = normalized.indexOf(keyword, index + 1);
        }
        return false;
    }

    private static String normalizeText(String value) {
        String decomposed = Normalizer.normalize(value.strip(), Normalizer.Form.NFD);
        return decomposed.replaceAll("\\p{M}+", "").replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }
}
