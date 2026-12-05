# MagicArchive Editor Guardians (`com.taverna.magicarchive.editor`)

Pacote Editor isolado (UPM local) para inspeção somente leitura de contratos, referências serializadas e Missing Scripts no Unity Editor.

## Garantias e Limites
- **Somente leitura por padrão:** nunca modifica import settings, nunca salva cenas ou prefabs automaticamente.
- **Respeito a cenas sujas:** verifica `EditorSceneManager` sem descartar ou sobrescrever alterações abertas.
- **Batchmode seguro:** apenas métodos allowlisted em `MagicArchiveBatchRunner` (`RunReferenceScan`, `RunSelectedTests`), com versão compatível, sem `Temp/UnityLockfile` concorrente e mediante autorização explícita no serviço local.
- **Sem dependências externas:** não instala pacotes de networking, profiler ou IA de terceiros.
