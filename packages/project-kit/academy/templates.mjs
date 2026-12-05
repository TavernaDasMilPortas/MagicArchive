import { id, hash } from '../../domain/index.mjs';

export const ROLES = Object.freeze({
  coordinator: {
    role: 'coordinator',
    title: 'Arquimago',
    family: 'arquimago',
    defaultKind: 'skill',
    description: 'Coordenação de planos ponderados, seleção de contexto e delegação cooperativa.'
  },
  discipline: {
    role: 'discipline',
    title: 'Mestra',
    family: 'conselho',
    defaultKind: 'skill',
    description: 'Parecer técnico de arquitetura e contratos entre sistemas.'
  },
  builder: {
    role: 'builder',
    title: 'Construtora',
    family: 'artifice',
    defaultKind: 'skill',
    description: 'Implementação especializada em escopo delimitado por sistema.'
  },
  checker: {
    role: 'checker',
    title: 'Guardião',
    family: 'guardiao',
    defaultKind: 'skill',
    description: 'Verificações determinísticas, contratos e detecção de regressões.'
  },
  reporter: {
    role: 'reporter',
    title: 'Relatora',
    family: 'arauto',
    defaultKind: 'skill',
    description: 'Síntese de evidências, critérios pendentes e fechamento proporcional.'
  },
  walkthrough: {
    role: 'walkthrough',
    title: 'Cronista',
    family: 'escriva',
    defaultKind: 'skill',
    description: 'Registro de walkthrough técnico e alterações observadas.'
  },
  gdd: {
    role: 'gdd',
    title: 'Cartógrafa',
    family: 'escriva',
    defaultKind: 'skill',
    description: 'Mapeamento de impacto em GDD, dossiês e fronteiras de sistemas.'
  },
  decree: {
    role: 'decree',
    title: 'Decreto Arcano',
    family: 'decreto',
    defaultKind: 'rule',
    description: 'Regra versionada aprovada para prevenir reincidência de incidentes.'
  }
});

const ALLOWED_KINDS = new Set(['skill', 'agent', 'rule', 'workflow', 'decree']);

function validateRelativeSafePath(p) {
  if (typeof p !== 'string' || !p.trim() || p.includes('..') || p.startsWith('/') || /^[a-zA-Z]:/.test(p) || p.includes('\\')) {
    throw new Error('Unsafe relative path in template spec: ' + p);
  }
  return p.trim();
}

function listField(arr) {
  return Array.isArray(arr) && arr.length ? arr.map(x => `- ${String(x)}`).join('\n') : '- (nenhum declarado)';
}

export function renderTemplate(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('Template specification required');
  const candidateId = id(spec.candidateId ?? spec.id, 'candidateId');
  const roleKey = spec.role ?? 'checker';
  const roleMeta = ROLES[roleKey];
  if (!roleMeta) throw new Error('Unsupported template role: ' + roleKey);

  const targetKind = spec.targetKind ?? roleMeta.defaultKind;
  if (!ALLOWED_KINDS.has(targetKind)) throw new Error('Unsupported targetKind: ' + targetKind);

  const title = String(spec.title ?? roleMeta.title).trim();
  if (!title) throw new Error('Template title required');

  const description = String(spec.description ?? spec.reason ?? roleMeta.description).trim();
  const scope = spec.scope === 'general' ? 'general' : 'project';
  const paths = (Array.isArray(spec.paths) ? spec.paths : []).map(validateRelativeSafePath);
  const competencies = Array.isArray(spec.competencies) ? spec.competencies.map(String) : [];
  const triggers = Array.isArray(spec.triggers) ? spec.triggers.map(String) : [];
  const exclusions = Array.isArray(spec.exclusions) ? spec.exclusions.map(String) : [];
  const acceptance = Array.isArray(spec.acceptance) ? spec.acceptance.map(String) : [String(spec.acceptance ?? 'Verificação determinística e revisão humana')];
  const rollbackPlan = String(spec.rollbackPlan ?? 'Reverter operação registrada no journal da Academia sem alterar arquivos alheios.').trim();
  const validExample = String(spec.validExample ?? 'Contrato completo com evidências independentes.');
  const invalidExample = String(spec.invalidExample ?? 'Referência ausente ou alteração fora do escopo.');

  const files = [];
  const portableNote = targetKind === 'agent'
    ? 'Formato portável para revisão humana; confirmar suporte e discovery nativo de definições de agente no host Antigravity antes de declarar ativação.'
    : 'Materialização compatível com estrutura local `.agents/` (discovery no host depende de validação real).';

  if (targetKind === 'skill') {
    const skillMd = [
      '---',
      `name: ${candidateId}`,
      `description: ${description.replace(/\r?\n/g, ' ')}`,
      '---',
      '',
      `# ${title} (${roleMeta.title})`,
      '',
      `- **ID:** \`${candidateId}\``,
      `- **Escopo:** \`${scope}\``,
      `- **Família / Papel:** \`${roleMeta.family}\` / \`${roleMeta.role}\``,
      '',
      '## Competências',
      listField(competencies),
      '',
      '## Gatilhos',
      listField(triggers),
      '',
      '## Exclusões explícitas',
      listField(exclusions),
      '',
      '## Caminhos associados',
      listField(paths),
      '',
      '## Exemplos',
      `- **Válido:** ${validExample}`,
      `- **Defeituoso:** ${invalidExample}`,
      '',
      '## Critérios de aceite',
      listField(acceptance),
      '',
      '## Plano de reversão',
      rollbackPlan,
      ''
    ].join('\n');
    files.push({
      relativePath: `.agents/skills/${candidateId}/SKILL.md`,
      content: skillMd
    });
  } else if (targetKind === 'rule' || targetKind === 'decree') {
    const ruleMd = [
      `# ${title}`,
      '',
      `- **ID:** \`${candidateId}\``,
      `- **Tipo:** \`${targetKind}\``,
      `- **Escopo:** \`${scope}\``,
      '',
      '## Regra / Motivação',
      description,
      '',
      '## Gatilhos e caminhos',
      listField([...triggers, ...paths]),
      '',
      '## Exemplos',
      `- **Conforme:** ${validExample}`,
      `- **Violação:** ${invalidExample}`,
      '',
      '## Reversão',
      rollbackPlan,
      ''
    ].join('\n');
    files.push({
      relativePath: `.agents/rules/${candidateId}.md`,
      content: ruleMd
    });
  } else if (targetKind === 'workflow') {
    const wfMd = [
      '---',
      `description: ${description.replace(/\r?\n/g, ' ')}`,
      '---',
      '',
      `# ${title}`,
      '',
      '## Passos obrigatórios',
      listField(acceptance),
      '',
      '## Escopo de caminhos',
      listField(paths),
      ''
    ].join('\n');
    files.push({
      relativePath: `.agents/workflows/${candidateId}.md`,
      content: wfMd
    });
  } else if (targetKind === 'agent') {
    const defJson = JSON.stringify({
      id: candidateId,
      role: roleMeta.role,
      family: roleMeta.family,
      title,
      scope,
      description,
      competencies,
      triggers,
      exclusions,
      paths,
      acceptance,
      rollbackPlan,
      note: portableNote
    }, null, 2) + '\n';
    files.push({
      relativePath: `docs/magicarchive/agents/${candidateId}.json`,
      content: defJson
    });
    files.push({
      relativePath: `docs/magicarchive/agents/${candidateId}.md`,
      content: `# ${title}\n\n${portableNote}\n\n- ID: \`${candidateId}\`\n- Papel: \`${roleMeta.role}\`\n\n${description}\n`
    });
  }

  const fileEntries = files.map(f => ({
    relativePath: f.relativePath,
    content: f.content,
    sha256: hash(f.content),
    bytes: Buffer.byteLength(f.content, 'utf8')
  }));

  return {
    candidateId,
    role: roleMeta.role,
    targetKind,
    title,
    scope,
    portableNote,
    files: fileEntries
  };
}
