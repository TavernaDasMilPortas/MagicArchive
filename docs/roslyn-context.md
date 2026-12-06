# Portal Arcano — análise semântica Roslyn (P07, parcial)

A ferramenta usa o Roslyn incluído no SDK .NET 8, sem compilar o projeto Unity nem executar seus assemblies, analyzers ou generators. A versão do SDK é uma dependência determinística opcional, não um executor de IA. O ZIP não redistribui os binários Roslyn nesta fatia; o usuário pode construir a ferramenta a partir do SDK local.

1. No checkout confiável do MagicArchive, entre em `packages/portal-unity/roslyn` e execute `dotnet build MagicArchive.Roslyn.csproj -c Release`. O `global.json` local exige SDK 8.0 (roll-forward dentro da versão). Volte à raiz do MagicArchive antes do passo 3.
2. No projeto com o UPM MagicArchive instalado, selecione um script e use **MagicArchive > Export Roslyn context for selected script**. O Editor deve estar ocioso. Salve o JSON em local privado. O contexto contém assembly, asmdef, fontes, defines, referências e opções conhecidas. Não grava cenas.
3. Execute `node scripts/roslyn-inspect.mjs "<raiz do projeto>" "<context.json>" "<Unity Editor applicationContentsPath>"`. O terceiro caminho é explícito e opcional; sua falta reduz a cobertura das referências do Editor. No Windows costuma ser a pasta Data da instalação do Editor.

O relatório local inclui hashes, tipos plenamente qualificados, herança genérica, interfaces, declarações parciais, membros, relações de símbolos e IDs/posições de diagnósticos. Não inclui corpos de fonte, mensagens de diagnóstico ou caminhos absolutos. Não compartilhar automaticamente: nomes de símbolos e caminhos relativos ainda podem ser privados.

A análise é de uma única assembly e contexto fornecido, com limites. Referências ou arquivos indisponíveis, opções/analyzers não modelados, diagnósticos, nomes não resolvidos e limites de resultado reduzem a cobertura. Roslyn não valida serialização, execução, geração de código ou compilação real Unity; nenhum resultado autoriza instalação/promoção. O exportador UPM ainda requer teste real no Editor. Referências: https://learn.microsoft.com/en-us/dotnet/csharp/roslyn-sdk/work-with-semantics e https://docs.unity3d.com/ScriptReference/Compilation.CompilationPipeline.html .
