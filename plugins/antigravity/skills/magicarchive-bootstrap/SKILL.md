---
name: magicarchive-bootstrap
description: Conduza o Ritual de Fundação da Biblioteca para inventariar um projeto recém-conectado, propor a Guilda adaptativa, gerar dossiês iniciais e materializar definições via Academia sem modificar gameplay.
---

# Ritual de Fundação da Biblioteca (`magicarchive-bootstrap`)

Execute as etapas abaixo de forma progressiva, econômica em contexto e verificável:

1. **Inventário determinístico inicial:** Chame `discover_project` (estágio `overview`, depois `systems`, `docs`, `agents`, `dependencies`, `git` e `risks` conforme necessidade). Nunca leia o repositório inteiro no prompt.
2. **Investigação sob demanda:** Leia apenas pontos de entrada, `.asmdef`, `package.json` ou dossiês necessários para esclarecer fronteiras reais entre sistemas.
3. **Identificação de sistemas & mapa arquitetônico:** Consolide os sistemas observados e consulte `get_architecture_map` para validar nós e arestas de dependência.
4. **Riscos e lacunas:** Liste sistemas sem testes, dossiês ausentes/desatualizados e riscos de serialização ou integração.
5. **Reuso e preservação:** Importe agentes, skills, regras e workflows existentes. No projeto **Fragmentos**, preserve integralmente a **Colmeia** (`docs/colmeia/catalogo.json`) e **nunca** crie um segundo coordenador.
6. **Composição adaptativa da Guilda:** Chame `propose_foundation`. Utilize os papéis fundamentais (`Arquimago`, `Relatora`, `Cronista`, `Cartógrafa`, `Guardião`) reaproveitando equivalentes, e proponha `Mestras`, `Artífices` e `Guardiões` específicos apenas quando houver evidência real no projeto. Nunca defina um número fixo e não crie especialistas de narrativa por padrão.
7. **Dossiês e Guardiões:** Gere dossiês iniciais por sistema vinculados ao commit inspecionado, separando explicitamente **Fatos Observados**, **Intenções Documentadas** e **Hipóteses**. Selecione Guardiões aplicáveis (`sugerir_verificadores`) e proponha decretos arcanos pertinentes.
8. **Aprovação e Materialização:** Apresente a proposta consolidada ao usuário (nunca aprove ou instale por conta própria). Após aprovação explícita na UI ou API, a materialização grava apenas configurações, dossiês e definições via Academia (`docs/magicarchive/` e `.agents/`), nunca alterando código de gameplay ou aplicação.
9. **Disponibilidade real no host:** Não confunda definição cadastrada com agente disponível no Antigravity; confirme o discovery real no host antes de marcar como confirmado.
10. **Biblioteca Arcana e Reconhecimento Incremental:** Após a fundação, use `run_reconnaissance` em checkpoints ou quando solicitado pelo usuário para detectar novos sistemas, mudanças de dependências e dossiês obsoletos sem rodar inferência a cada arquivo salvo.
